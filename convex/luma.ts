import { v } from "convex/values";
import { action, internalAction, httpAction } from "./_generated/server";
import type { Id } from "./_generated/dataModel";
import { seal, unseal } from "./lumaSecrets";
import type { ActionCtx } from "./_generated/server";
import { internal } from "./_generated/api";
import { fail, hostId } from "./model";
import {
  contactPhoto,
  digest,
  eventDetails,
  guestDetails,
  lumaLink,
  normalizeEmail,
  object,
  text,
  verifyLumaSignature,
} from "../lib/luma";
import { hashKey } from "./replyModel";
import { detailsValidator } from "./lumaData";

export const addCalendar = action({
  args: { apiKey: v.string(), label: v.string() },
  returns: v.id("lumaAccounts"),
  handler: async (ctx, a): Promise<Id<"lumaAccounts">> => {
    const owner = await hostId(ctx);
    if (!owner) fail("Sign in as the host first.");
    await ctx.runMutation(internal.lumaAccounts.begin, {});
    const key = a.apiKey.trim();
    if (key.length < 10 || key.length > 1000 || /\s/.test(key))
      fail("Check your Luma calendar API key.");
    // Encrypt before making external requests so a missing platform secret fails safely.
    let encryptedKey: string;
    try {
      encryptedKey = await seal(key, owner);
    } catch {
      fail(
        "Calendar connections are temporarily unavailable. Try again later.",
      );
    }
    try {
      await get(key, "/v1/users/get-self", {});
    } catch {
      fail(
        "Luma could not verify that key. Check the key and your calendar’s Luma Plus subscription.",
      );
    }
    const id: Id<"lumaAccounts"> = await ctx.runMutation(
      internal.lumaAccounts.store,
      {
        label: a.label.trim().slice(0, 60) || "My Luma calendar",
        fingerprint: await digest(key),
        encryptedKey,
      },
    );
    await activateWebhook(ctx, id, key, owner);
    return id;
  },
});
async function activateWebhook(
  ctx: ActionCtx,
  id: Id<"lumaAccounts">,
  key: string,
  owner: string,
) {
  if (!(await ctx.runMutation(internal.lumaAccounts.reserveWebhook, { id })))
    return;
  try {
    const response = await fetch(
      "https://public-api.luma.com/v2/webhooks/create",
      {
        method: "POST",
        headers: { "x-luma-api-key": key, "Content-Type": "application/json" },
        body: JSON.stringify({
          url: process.env.CONVEX_SITE_URL + "/luma/webhook?account=" + id,
          event_types: [
            "guest.registered",
            "guest.updated",
            "event.updated",
            "event.canceled",
          ],
        }),
        signal: AbortSignal.timeout(15000),
        redirect: "error",
      },
    );
    if (!response.ok) return;
    const data = object(await response.json());
    if (!text(data.secret) || !text(data.id)) return;
    await ctx.runMutation(internal.lumaAccounts.setWebhook, {
      id,
      encryptedWebhook: await seal(text(data.secret), owner),
      webhookId: text(data.id),
    });
  } catch {
    /* The connection remains available for manual sync; the host can retry activation. */
  }
}
export const enableUpdates = action({
  args: { accountId: v.id("lumaAccounts") },
  returns: v.null(),
  handler: async (ctx, { accountId }) => {
    const { key } = await requireCalendarHost(ctx, accountId);
    const owner = (await hostId(ctx))!;
    await ctx.runMutation(internal.lumaAccounts.begin, {});
    await activateWebhook(ctx, accountId, key, owner);
    return null;
  },
});

async function requireCalendarHost(
  ctx: ActionCtx,
  accountId?: Id<"lumaAccounts">,
): Promise<{ key: string; accountId: Id<"lumaAccounts"> | undefined }> {
  const owner = await hostId(ctx);
  if (!owner) fail("Sign in as the Paca host first.");
  if (accountId) {
    const account = await ctx.runQuery(internal.lumaAccounts.read, {
      id: accountId,
    });
    if (!account || account.owner !== owner || !account.active)
      fail("Connect your own Luma calendar first.");
    if (account.kind === "oauth") fail("Luma sign-in uses scheduled refresh and does not need API-key webhook activation.");
    return { key: await unseal(account.encryptedKey, owner), accountId };
  }
  if (owner === process.env.LUMA_HOST_USER_ID && process.env.LUMA_API_KEY)
    return { key: process.env.LUMA_API_KEY, accountId: undefined };
  fail("Choose one of your connected Luma calendars.");
}
async function get(key: string, path: string, params: Record<string, string>) {
  const response = await fetch(
    "https://public-api.luma.com" + path + "?" + new URLSearchParams(params),
    {
      headers: { "x-luma-api-key": key },
      signal: AbortSignal.timeout(15000),
      redirect: "error",
    },
  );
  if (!response.ok) throw Error("Luma request failed");
  return object(await response.json());
}
async function resolve(link: string, key: string) {
  const canonical = lumaLink(link);
  if (!canonical)
    fail("Paste an https://luma.com/ or https://lu.ma/ event link.");
  const lookup = await get(key, "/v1/entities/lookup", { slug: canonical });
  const entity = object(lookup.entity);
  if (entity.type !== "event") fail("That link is not a Luma event.");
  const id = text(object(entity.event).id, 100);
  if (!/^evt-[\w-]+$/.test(id)) fail("Luma could not find that event.");
  const details = eventDetails(
    await get(key, "/v1/events/get", { event_id: id }),
  );
  if (!details.luma) details.luma = canonical;
  return details;
}
export const setup = action({
  args: {},
  returns: v.object({
    calendar: v.boolean(),
    email: v.boolean(),
    webhook: v.boolean(),
    hostId: v.string(),
  }),
  handler: async (ctx) => {
    const id = await hostId(ctx);
    if (!id) fail("Sign in as the host first.");
    return {
      calendar: !!process.env.LUMA_ENCRYPTION_KEY,
      email: !!process.env.RESEND_API_KEY && !!process.env.LUMA_EMAIL_FROM,
      webhook: !!process.env.LUMA_WEBHOOK_SECRET,
      hostId: id,
    };
  },
});
async function isOAuth(ctx: ActionCtx, accountId?: Id<"lumaAccounts">) {
  if (!accountId) return false;
  const owner=await hostId(ctx);
  const a=await ctx.runQuery(internal.lumaAccounts.read,{id:accountId});
  if(!owner||!a?.active||a.owner!==owner) fail("Connect your own Luma calendar first.");
  return a.kind === "oauth";
}
export const preview = action({
  args: { link: v.string(), accountId: v.optional(v.id("lumaAccounts")) },
  returns: detailsValidator,
  handler: async (
    ctx,
    { link, accountId },
  ): Promise<ReturnType<typeof eventDetails>> => {
    if (await isOAuth(ctx, accountId)) return ctx.runAction(internal.lumaOAuth.resolve,{accountId:accountId!,link});
    const { key } = await requireCalendarHost(ctx, accountId);
    try {
      return await resolve(link, key);
    } catch (e) {
      if (e && typeof e === "object" && "data" in e) throw e;
      fail(
        "Could not read this event. Check the link and the calendar’s Luma Plus API access.",
      );
    }
  },
});
export const connect = action({
  args: {
    link: v.string(),
    slug: v.string(),
    accountId: v.optional(v.id("lumaAccounts")),
  },
  returns: v.string(),
  handler: async (ctx, { link, slug, accountId }): Promise<string> => {
    let details;
    try {
      if (await isOAuth(ctx, accountId)) details = await ctx.runAction(internal.lumaOAuth.resolve,{accountId:accountId!,link});
      else {const {key}=await requireCalendarHost(ctx,accountId);details=await resolve(link,key);}
    } catch {
      fail(
        "Could not import the event. Check the calendar connection and try again.",
      );
    }
    const saved: string = await ctx.runMutation(internal.lumaData.connect, {
      slug,
      details,
      accountId,
    });
    await ctx.runMutation(internal.lumaData.queue, {
      lumaId: details.lumaId,
      accountId,
    });
    return saved;
  },
});
export const syncPage = internalAction({
  args: {
    id: v.id("lumaConnections"),
    run: v.string(),
    cursor: v.optional(v.string()),
    attempt: v.number(),
  },
  returns: v.null(),
  handler: async (ctx, args): Promise<null> => {
    const c = await ctx.runQuery(internal.lumaData.connection, { id: args.id });
    if (!c || c.run !== args.run) return null;
    try {
      let key: string;
      if (c.accountId) {
        const account = await ctx.runQuery(internal.lumaAccounts.read, {
          id: c.accountId,
        });
        if (!account?.active || account.owner !== c.owner)
          throw Error("Calendar disconnected");
        if (account.kind === "oauth") {
          const page = await ctx.runAction(internal.lumaOAuth.readPage,{id:args.id,run:args.run,cursor:args.cursor});
          if (!page) return null;
          const ok=await ctx.runMutation(internal.lumaData.upsertPage,{id:args.id,run:args.run,guests:page.guests,details:page.details});
          if (!ok) return null;
          if (page.next) await ctx.scheduler.runAfter(500,internal.luma.syncPage,{id:args.id,run:args.run,cursor:page.next,attempt:0});
          else await ctx.runMutation(internal.lumaData.finish,{id:args.id,run:args.run,cursor:null});
          return null;
        }
        key = await unseal(account.encryptedKey, c.owner);
      } else {
        if (
          c.owner !== process.env.LUMA_HOST_USER_ID ||
          !process.env.LUMA_API_KEY
        )
          throw Error("Calendar disconnected");
        key = process.env.LUMA_API_KEY;
      }
      const details = !args.cursor
        ? eventDetails(await get(key, "/v1/events/get", { event_id: c.lumaId }))
        : undefined;
      const page = await get(key, "/v1/events/guests/list", {
        event_id: c.lumaId,
        pagination_limit: "50",
        ...(args.cursor ? { pagination_cursor: args.cursor } : {}),
      });
      if (
        !Array.isArray(page.entries) ||
        page.entries.length > 100 ||
        typeof page.has_more !== "boolean"
      )
        throw Error("Invalid guest page");
      const guests = await Promise.all(
        page.entries.map(async (value) => {
          const { email, ...g } = guestDetails(value);
          const lookupUserId=text(object(value).user_id,100);
          return { ...g, emailHash: await digest(email), encryptedLookup:lookupUserId && process.env.LUMA_ENCRYPTION_KEY ? await seal(email,c.owner) : undefined, lookupUserId };
        }),
      );
      const ok = await ctx.runMutation(internal.lumaData.upsertPage, {
        id: args.id,
        run: args.run,
        guests,
        details,
      });
      if (!ok) return null;
      if (page.has_more) {
        if (!text(page.next_cursor) || page.next_cursor === args.cursor)
          throw Error("Invalid guest cursor");
        await ctx.scheduler.runAfter(500, internal.luma.syncPage, {
          id: args.id,
          run: args.run,
          cursor: text(page.next_cursor),
          attempt: 0,
        });
      } else
        await ctx.runMutation(internal.lumaData.finish, {
          id: args.id,
          run: args.run,
          cursor: null,
        });
    } catch {
      if (args.attempt < 3)
        await ctx.scheduler.runAfter(
          30000 * 2 ** args.attempt,
          internal.luma.syncPage,
          { ...args, attempt: args.attempt + 1 },
        );
      else
        await ctx.runMutation(internal.lumaData.syncFailed, {
          id: args.id,
          run: args.run,
        });
    }
    return null;
  },
});
export const webhook = httpAction(async (ctx, request) => {
  let secret = process.env.LUMA_WEBHOOK_SECRET;
  let accountId: Id<"lumaAccounts"> | undefined;
  const accountParam = new URL(request.url).searchParams.get("account");
  if (accountParam) {
    try {
      const account = await ctx.runQuery(internal.lumaAccounts.read, {
        id: accountParam as Id<"lumaAccounts">,
      });
      if (!account?.active || !account.encryptedWebhook)
        return new Response("Calendar unavailable", { status: 404 });
      secret = await unseal(account.encryptedWebhook, account.owner);
      accountId = account._id;
    } catch {
      return new Response("Calendar unavailable", { status: 404 });
    }
  }
  if (!secret) return new Response("Webhook not configured", { status: 503 });
  if (Number(request.headers.get("content-length")) > 1_000_000)
    return new Response("Too large", { status: 413 });
  const body = await request.text();
  if (body.length > 1_000_000)
    return new Response("Too large", { status: 413 });
  if (
    !(await verifyLumaSignature(
      secret,
      request.headers.get("Webhook-Signature") || "",
      body,
      Date.now(),
    ))
  )
    return new Response("Invalid signature", { status: 401 });
  let payload: Record<string, unknown>;
  try {
    payload = object(JSON.parse(body));
  } catch {
    return new Response("Invalid JSON", { status: 400 });
  }
  const type = text(payload.type),
    data = object(payload.data);
  if (
    ![
      "guest.registered",
      "guest.updated",
      "event.updated",
      "event.canceled",
    ].includes(type)
  )
    return new Response("Ignored", { status: 200 });
  const lumaId = text(
    type.startsWith("guest.") ? object(data.event).id : data.id,
    100,
  );
  if (!/^evt-[\w-]+$/.test(lumaId))
    return new Response("Invalid event", { status: 400 });
  await ctx.runMutation(internal.lumaData.queue, {
    lumaId,
    accountId,
    webhook: true,
    canceled: type === "event.canceled",
  });
  return new Response("Accepted", { status: 200 });
});
export const requestCode = action({
  args: { slug: v.string(), email: v.string(), requestKey: v.string() },
  returns: v.null(),
  handler: async (ctx, a): Promise<null> => {
    const secret = process.env.RESEND_API_KEY,
      from = process.env.LUMA_EMAIL_FROM;
    if (!secret || !from)
      fail(
        "Email verification isn’t activated for this potluck yet. Please check back with your host.",
      );
    let email;
    try {
      email = normalizeEmail(a.email);
    } catch {
      fail("Enter a valid email address.");
    }
    const requestHash = await hashKey(a.requestKey),
      emailHash = await digest(email);
    // Rejection sampling avoids bias in six-digit verification codes.
    let n: number;
    do {
      n = crypto.getRandomValues(new Uint32Array(1))[0];
    } while (n >= 4294000000);
    const code = String(n % 1000000).padStart(6, "0");
    const issue: boolean = await ctx.runMutation(internal.lumaData.issueCode, {
      slug: a.slug,
      emailHash,
      requestHash,
      codeHash: await digest(`${a.slug}|${emailHash}|${requestHash}|${code}`),
    });
    if (issue) {
      const response = await fetch("https://api.resend.com/emails", {
        method: "POST",
        headers: {
          Authorization: "Bearer " + secret,
          "Content-Type": "application/json",
          "Idempotency-Key": "paca-luma/" + requestHash,
        },
        body: JSON.stringify({
          from,
          to: [email],
          subject: "Your Paca Potluck code",
          text: `Your code is ${code}. It expires in 10 minutes. Use it only on Paca Potluck to choose your alpaca and dish. If you didn’t request this, ignore this email.`,
        }),
        signal: AbortSignal.timeout(15000),
      });
      // Keep delivery failure indistinguishable from a missing/unapproved RSVP.
      if (!response.ok)
        console.warn(
          "Paca Luma verification email delivery failed",
          response.status,
        );
    }
    return null;
  },
});

export const lookupPhoto = internalAction({
  args: { connectionId: v.id("lumaConnections"), guestId: v.id("lumaGuests"), encryptedLookup: v.optional(v.string()), name: v.string(), emailHash: v.string(), userId: v.string(), requestedAt: v.number() },
  returns: v.null(),
  handler: async (ctx, a): Promise<null> => {
    const c = await ctx.runQuery(internal.lumaData.connection, { id: a.connectionId });
    if (!c) return null;
    let photo: string | null;
    try {
      const account = c.accountId ? await ctx.runQuery(internal.lumaAccounts.read, { id: c.accountId }) : null;
      if (c.accountId && (!account?.active || account.owner !== c.owner)) return null;
      if (c.accountId && account?.kind === "oauth") {
        photo = await ctx.runAction(internal.lumaOAuth.lookupPhoto, {
          accountId: c.accountId, owner: c.owner, eventId: c.lumaId, userId: a.userId, encryptedLookup: a.encryptedLookup, name: a.name,
        });
      } else {
        const key = account ? await unseal(account.encryptedKey, c.owner) :
          c.owner === process.env.LUMA_HOST_USER_ID ? process.env.LUMA_API_KEY : undefined;
        if (!key) return null;
        const lookup = a.encryptedLookup ? await unseal(a.encryptedLookup, c.owner) : a.name;
        const result = await get(key, "/v1/calendars/contacts/list", { query: lookup, pagination_limit: "10" });
        photo = contactPhoto(result, a.userId);
      }
    } catch {
      // Some hosts can manage the event without access to its calendar contacts.
      return null;
    }
    await ctx.runMutation(internal.lumaData.storeProfilePhoto, {
      guestId: a.guestId, emailHash: a.emailHash, requestedAt: a.requestedAt, photo,
    });
    return null;
  },
});
