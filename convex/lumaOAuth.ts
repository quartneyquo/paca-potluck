"use node";
import { potluckOrigin } from "../lib/publicHost";
import { v } from "convex/values";
import { action, internalAction } from "./_generated/server";
import { internal } from "./_generated/api";
import { seal, unseal } from "./lumaSecrets";
import { contactPhoto, digest, object, text, eventDetails, guestDetails, lumaLink } from "../lib/luma";
import { detailsValidator, guestValidator } from "./lumaData";
import { fail, hostId } from "./model";
import { randomBytes, createHash } from "node:crypto";
import { Client } from "@modelcontextprotocol/sdk/client/index.js";
import { StreamableHTTPClientTransport } from "@modelcontextprotocol/sdk/client/streamableHttp.js";
import type { ActionCtx } from "./_generated/server";
import type { Id } from "./_generated/dataModel";
const origin = () =>
  process.env.PUBLIC_SITE_URL || "https://paca-potluck.vercel.app";
const clientId = () => origin() + "/api/luma/client";
const redirect = (branded?: boolean) => (branded ? potluckOrigin : origin()) + "/api/luma/connect";
const resource = "https://mcp.luma.com";
async function tokens(body: Record<string, string>) {
  const response = await fetch("https://api.luma.com/oauth/token", {
    method: "POST",
    body: new URLSearchParams({ ...body, client_id: clientId(), resource }),
    signal: AbortSignal.timeout(15000),
    redirect: "error",
  });
  if (!response.ok) throw Error("Reconnect Luma to continue.");
  const data = object(await response.json());
  if (
    !text(data.access_token) ||
    data.token_type?.toString().toLowerCase() !== "bearer"
  )
    throw Error("Invalid Luma session.");
  const seconds = Number(data.expires_in);
  return {
    access: text(data.access_token, 20000),
    refresh: text(data.refresh_token, 20000) || undefined,
    expires:
      Date.now() +
      Math.max(60, Math.min(Number.isFinite(seconds) ? seconds : 3600, 86400)) *
        1000,
  };
}
export const start = action({
  args: { bindingHash: v.string(), brandedCallback: v.optional(v.boolean()) },
  returns: v.object({ url: v.string(), state: v.string() }),
  handler: async (ctx, { bindingHash, brandedCallback }) => {
    const owner = await hostId(ctx);
    if (!owner) fail("Sign in as the host first.");
    if (!/^[a-f0-9]{64}$/.test(bindingHash)) fail("Restart Luma sign-in.");
    await ctx.runMutation(internal.lumaAccounts.begin, {});
    const state = randomBytes(32).toString("hex"),
      verifier = randomBytes(32).toString("base64url");
    await ctx.runMutation(internal.lumaOAuthData.start, {
      stateHash: await digest(state),
      bindingHash,
      verifier: await seal(verifier, owner),
    });
    const params = new URLSearchParams({
      credential_type: "personal",
      client_id: clientId(),
      redirect_uri: redirect(brandedCallback),
      response_type: "code",
      state,
      resource,
      code_challenge_method: "S256",
      code_challenge: createHash("sha256").update(verifier).digest("base64url"),
    });
    return { url: "https://luma.com/oauth/consent?" + params, state };
  },
});
export const finish = action({
  args: { state: v.string(), binding: v.string(), code: v.string(), brandedCallback: v.optional(v.boolean()) },
  returns: v.null(),
  handler: async (ctx, a): Promise<null> => {
    if (!a.code || a.code.length > 4096) fail("Restart Luma sign-in.");
    const flow = await ctx.runMutation(internal.lumaOAuthData.consume, {
      state: a.state,
      binding: a.binding,
    });
    if (!flow) fail("This sign-in expired. Start again.");
    const session = await tokens({
      grant_type: "authorization_code",
      code: a.code,
      redirect_uri: redirect(a.brandedCallback),
      code_verifier: await unseal(flow.verifier, flow.owner),
    });
    await ctx.runMutation(internal.lumaOAuthData.store, {
      owner: flow.owner,
      encryptedKey: await seal(session.access, flow.owner),
      encryptedRefresh: session.refresh
        ? await seal(session.refresh, flow.owner)
        : undefined,
      expiresAt: session.expires,
      fingerprint: await digest(session.access),
    });
    return null;
  },
});
export async function access(
  ctx: ActionCtx,
  id: Id<"lumaAccounts">,
  expectedOwner: string,
): Promise<string> {
  const a = await ctx.runQuery(internal.lumaAccounts.read, { id });
  if (!a?.active || a.kind !== "oauth" || a.owner !== expectedOwner)
    throw Error("Luma connection unavailable.");
  if ((a.expiresAt || 0) > Date.now() + 60000)
    return unseal(a.encryptedKey, a.owner);
  if (!a.encryptedRefresh) throw Error("Reconnect Luma to continue.");
  const lease = randomBytes(16).toString("hex");
  if (
    !(await ctx.runMutation(internal.lumaOAuthData.reserveRefresh, {
      id,
      lease,
    }))
  )
    throw Error("Luma is reconnecting. Try again shortly.");
  const session = await tokens({
    grant_type: "refresh_token",
    refresh_token: await unseal(a.encryptedRefresh, a.owner),
  });
  const saved = await ctx.runMutation(internal.lumaOAuthData.saveRefresh, {
    id,
    lease,
    encryptedKey: await seal(session.access, a.owner),
    encryptedRefresh: session.refresh
      ? await seal(session.refresh, a.owner)
      : undefined,
    expiresAt: session.expires,
  });
  if (!saved) throw Error("Luma was disconnected.");
  return session.access;
}
async function withMcp<T>(
  token: string,
  work: (client: Client) => Promise<T>,
): Promise<T> {
  const client = new Client({ name: "Paca Potluck", version: "1.0" });
  try {
    await client.connect(
      new StreamableHTTPClientTransport(new URL(resource), {
        requestInit: { headers: { Authorization: "Bearer " + token } },
      }),
    );
    return await work(client);
  } finally {
    await client.close();
  }
}
const calendarValidator = v.object({ id: v.string(), name: v.string() });
const eventValidator = v.object({ id: v.string(), title: v.string(), link: v.string(), start: v.string() });
async function read(client: Client, name: string, args: Record<string, unknown>) {
  const result = await client.callTool({ name, arguments: args }, undefined, { timeout: 20000 });
  if (result.isError) throw Error("Luma could not read this calendar. Reconnect or check your access.");
  if (result.structuredContent) return object(result.structuredContent);
  const blocks = result.content as Array<{type: string; text?: string}>;
  return object(JSON.parse(blocks.filter(b => b.type === "text").map(b => b.text).join("\n")));
}
async function ownedToken(ctx: ActionCtx, accountId: Id<"lumaAccounts">) {
  const owner = await hostId(ctx);
  if (!owner) fail("Sign in as the host first.");
  return access(ctx, accountId, owner);
}
function entries(data: Record<string, unknown>, max: number) {
  if (!Array.isArray(data.entries) || data.entries.length > max) throw Error("Invalid Luma response.");
  return data.entries;
}
function next(data: Record<string, unknown>, cursor?: string) {
  if (typeof data.has_more !== "boolean") throw Error("Invalid Luma page.");
  if (!data.has_more) return null;
  const value = text(data.next_cursor, 2048);
  if (!value || value === cursor) throw Error("Invalid Luma pagination.");
  return value;
}
async function managedEvent(client: Client, eventId: string) {
  const e = await read(client, "get_event", {event_id: eventId});
  if (e.view !== "manage") fail("Choose an event you manage on Luma.");
  return eventDetails(e);
}
export const calendars = action({
  args: {accountId: v.id("lumaAccounts")}, returns: v.array(calendarValidator),
  handler: async (ctx, a): Promise<Array<{id:string; name:string}>> =>
    withMcp(await ownedToken(ctx, a.accountId), async client =>
      entries(await read(client, "list_calendars", {}), 500).map(x => {
        const c = object(x);
        if (!text(c.id) || !text(c.name)) throw Error("Invalid Luma calendar.");
        return {id:text(c.id,100), name:text(c.name,100)};
      })),
});
export const events = action({
  args: {accountId:v.id("lumaAccounts"),calendarId:v.string(),cursor:v.optional(v.string())},
  returns:v.object({entries:v.array(eventValidator),next:v.union(v.string(),v.null())}),
  handler:async(ctx,a):Promise<{entries:Array<{id:string;title:string;link:string;start:string}>;next:string|null}> => {
    if (!/^cal-[\w-]+$/.test(a.calendarId) || (a.cursor?.length || 0)>2048) fail("Choose a Luma calendar.");
    return withMcp(await ownedToken(ctx,a.accountId),async client=>{
      const data=await read(client,"list_calendar_events",{calendar_id:a.calendarId,limit:50,...(a.cursor?{cursor:a.cursor}:{})});
      return {entries:entries(data,50).map(object).filter(e=>e.platform==="luma"&&e.access==="manage").map(e=>({id:text(e.id,100),title:text(e.name,90),link:lumaLink(text(e.url)),start:text(e.start_at,100)})),next:next(data,a.cursor)};
    });
  },
});
export const resolve = internalAction({
  args:{accountId:v.id("lumaAccounts"),link:v.string()},returns:detailsValidator,
  handler:async(ctx,a):Promise<ReturnType<typeof eventDetails>>=> {
    const link=lumaLink(a.link); if(!link) fail("Paste a Luma event link.");
    return withMcp(await ownedToken(ctx,a.accountId),async client=>{
      const lookup=await read(client,"lookup_entity",{slug:link}), entity=object(lookup.entity);
      const id=text(object(entity.event).id,100);
      if(entity.type!=="event"||!/^evt-[\w-]+$/.test(id)) fail("That link is not a Luma event.");
      return managedEvent(client,id);
    });
  },
});
export const readPage = internalAction({
 args:{id:v.id("lumaConnections"),run:v.string(),cursor:v.optional(v.string())},
 returns:v.union(v.null(),v.object({details:v.optional(detailsValidator),guests:v.array(guestValidator),next:v.union(v.string(),v.null())})),
 handler:async(ctx,a):Promise<null|{details?:ReturnType<typeof eventDetails>;guests:Array<Omit<ReturnType<typeof guestDetails>,"email">&{emailHash:string}>;next:string|null}>=>{
  const c=await ctx.runQuery(internal.lumaData.connection,{id:a.id});
  if(!c||c.run!==a.run||!c.accountId)return null;
  return withMcp(await access(ctx,c.accountId,c.owner),async client=>{
   const details=!a.cursor?await managedEvent(client,c.lumaId):undefined;
   const data=await read(client,"list_guests",{event_id:c.lumaId,limit:50,...(a.cursor?{cursor:a.cursor}:{})});
   const guests=await Promise.all(entries(data,50).map(async value=>{
     const {email,...g}=guestDetails(value); const lookupUserId=text(object(value).user_id,100);return {...g,emailHash:await digest(email),encryptedLookup:lookupUserId && process.env.LUMA_ENCRYPTION_KEY ? await seal(email,c.owner) : undefined,lookupUserId};
   }));
   return {details,guests,next:next(data,a.cursor)};
  });
 }
});

export const lookupPhoto = internalAction({
  args: { accountId: v.id("lumaAccounts"), owner: v.string(), eventId: v.string(), userId: v.string(), encryptedLookup: v.optional(v.string()), name: v.string() },
  returns: v.union(v.string(), v.null()),
  handler: async (ctx, args): Promise<string | null> => {
    return withMcp(await access(ctx, args.accountId, args.owner), async client => {
      const event = await read(client, "get_event", { event_id: args.eventId });
      if (event.view !== "manage" || !event.calendar_id) throw Error("Calendar unavailable.");
      const result = await read(client, "list_calendar_contacts", {
        calendar_id: event.calendar_id, query: args.encryptedLookup ? await unseal(args.encryptedLookup,args.owner) : args.name, limit: 10,
      });
      return contactPhoto(result, args.userId);
    });
  },
});
