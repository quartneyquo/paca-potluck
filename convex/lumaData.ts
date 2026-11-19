import { v } from "convex/values";
import { paginationOptsValidator, paginationResultValidator } from "convex/server";
import {
  internalMutation,
  internalQuery,
  mutation,
  query,
} from "./_generated/server";
import { internal, components } from "./_generated/api";
import { bySlug, owned, fail, photoChanges, replyFields, user } from "./model";
import { hashKey, findGuestReply, saveGuestReply } from "./replyModel";
import { applyAttendance, lumaGuest, lumaEnabled } from "./lumaModel";
import { digest } from "../lib/luma";
import { RateLimiter, HOUR, MINUTE } from "@convex-dev/rate-limiter";

const limits = new RateLimiter(components.rateLimiter, {
  lumaEmail: { kind: "token bucket", rate: 4, period: HOUR, capacity: 2 },
  lumaEventEmail: {
    kind: "token bucket",
    rate: 100,
    period: HOUR,
    capacity: 20,
  },
  lumaHostSync: { kind: "token bucket", rate: 2, period: MINUTE, capacity: 1 },
});
export const detailsValidator = v.object({
  lumaId: v.string(),
  luma: v.string(),
  title: v.string(),
  when: v.string(),
  address: v.string(),
  description: v.string(),
  linkedCover: v.string(),
  plus: v.boolean(),
  hostName: v.string(),
});
export const guestValidator = v.object({
  encryptedLookup: v.optional(v.string()),
  lookupUserId: v.optional(v.string()),
  lumaGuestId: v.string(),
  emailHash: v.string(),
  name: v.string(),
  status: v.string(),
  tickets: v.number(),
});

export const connect = internalMutation({
  args: {
    slug: v.string(),
    details: detailsValidator,
    accountId: v.optional(v.id("lumaAccounts")),
  },
  returns: v.string(),
  handler: async (ctx, { slug, details, accountId }) => {
    const owner = await user(ctx);
    if (accountId) {
      const account = await ctx.db.get("lumaAccounts", accountId);
      if (!account?.active || account.owner !== owner)
        fail("Calendar access required.");
    }
    const existing = await ctx.db
      .query("lumaConnections")
      .withIndex("by_lumaId", (q) => q.eq("lumaId", details.lumaId))
      .unique();
    if (existing) {
      const event = await ctx.db.get("events", existing.eventId);
      if (!event || event.owner !== owner)
        fail("This Luma event is already connected to another host.");
      if (existing.accountId !== accountId)
        await ctx.db.patch("lumaConnections", existing._id, {
          accountId,
          run: undefined,
        });
      const account =
        accountId && (await ctx.db.get("lumaAccounts", accountId));
      await ctx.db.patch("lumaConnections", existing._id, {
        nextPoll:
          account && account.kind === "oauth" ? Date.now() + 120000 : undefined,
      });
      return event.slug;
    }
    if (!/^[a-f0-9]{32}$/.test(slug) || (await bySlug(ctx, slug)))
      fail("Please start a fresh invitation.");
    const { lumaId, ...fields } = details;
    const eventId = await ctx.db.insert("events", {
      ...fields,
      slug,
      owner,
      partiful: "",
      theme: "winter",
      count: 0,
      cards: 0,
    });
    const account = accountId && (await ctx.db.get("lumaAccounts", accountId));
    await ctx.db.insert("lumaConnections", {
      eventId,
      lumaId,
      rerun: false,
      accountId,
      nextPoll:
        account && account.kind === "oauth" ? Date.now() + 120000 : undefined,
    });
    return slug;
  },
});
// Bounded indexed batches keep refresh work small across all hosts. Moving the
// due time in the same transaction makes overlapping invocations idempotent.
export const poll = internalMutation({
  args: {},
  returns: v.null(),
  handler: async (ctx) => {
    const due = await ctx.db
      .query("lumaConnections")
      .withIndex("by_nextPoll", (q) =>
        q.gt("nextPoll", 0).lte("nextPoll", Date.now()),
      )
      .take(50);
    for (const c of due) {
      const a = c.accountId && (await ctx.db.get("lumaAccounts", c.accountId));
      const event = await ctx.db.get("events", c.eventId);
      if (
        !a ||
        !a.active ||
        a.kind !== "oauth" ||
        !event ||
        a.owner !== event.owner ||
        event.lumaCanceled
      ) {
        await ctx.db.patch("lumaConnections", c._id, { nextPoll: undefined });
        continue;
      }
      await ctx.db.patch("lumaConnections", c._id, {
        nextPoll: Date.now() + 120000,
      });
      await ctx.runMutation(internal.lumaData.queue, {
        lumaId: c.lumaId,
        accountId: c.accountId,
      });
    }
    return null;
  },
});
export const connection = internalQuery({
  args: { id: v.id("lumaConnections") },
  returns: v.union(
    v.null(),
    v.object({
      eventId: v.id("events"),
      lumaId: v.string(),
      run: v.optional(v.string()),
      owner: v.string(),
      accountId: v.optional(v.id("lumaAccounts")),
    }),
  ),
  handler: async (ctx, { id }) => {
    const connection = await ctx.db.get("lumaConnections", id);
    if (!connection) return null;
    const event = await ctx.db.get("events", connection.eventId);
    return event
      ? {
          eventId: event._id,
          lumaId: connection.lumaId,
          run: connection.run,
          owner: event.owner,
          accountId: connection.accountId,
        }
      : null;
  },
});
export const queue = internalMutation({
  args: {
    lumaId: v.string(),
    accountId: v.optional(v.id("lumaAccounts")),
    webhook: v.optional(v.boolean()),
    canceled: v.optional(v.boolean()),
  },
  returns: v.null(),
  handler: async (ctx, args) => {
    const c = await ctx.db
      .query("lumaConnections")
      .withIndex("by_lumaId", (q) => q.eq("lumaId", args.lumaId))
      .unique();
    if (!c || c.accountId !== args.accountId) return null;
    if (args.canceled)
      await ctx.db.patch("events", c.eventId, { lumaCanceled: true });
    const patch = args.webhook ? { webhookAt: Date.now() } : {};
    if (c.run) {
      await ctx.db.patch("lumaConnections", c._id, { ...patch, rerun: true });
      return null;
    }
    const run = crypto.randomUUID();
    await ctx.db.patch("lumaConnections", c._id, {
      ...patch,
      run,
      rerun: false,
      error: undefined,
    });
    await ctx.scheduler.runAfter(0, internal.luma.syncPage, {
      id: c._id,
      run,
      attempt: 0,
    });
    return null;
  },
});
export const requestSync = mutation({
  args: { slug: v.string() },
  returns: v.null(),
  handler: async (ctx, { slug }) => {
    const event = await owned(ctx, slug);
    const c = await ctx.db
      .query("lumaConnections")
      .withIndex("by_eventId", (q) => q.eq("eventId", event._id))
      .unique();
    if (!c) fail("Connect this Luma event first.");
    await limits.limit(ctx, "lumaHostSync", { key: event._id, throws: true });
    await ctx.runMutation(internal.lumaData.queue, {
      lumaId: c.lumaId,
      accountId: c.accountId,
    });
    return null;
  },
});
export const upsertPage = internalMutation({
  args: {
    id: v.id("lumaConnections"),
    run: v.string(),
    guests: v.array(guestValidator),
    details: v.optional(detailsValidator),
  },
  returns: v.boolean(),
  handler: async (ctx, { id, run, guests, details }) => {
    const c = await ctx.db.get("lumaConnections", id);
    if (!c || c.run !== run) return false;
    if (c.accountId) {
      const account = await ctx.db.get("lumaAccounts", c.accountId);
      const event = await ctx.db.get("events", c.eventId);
      if (!account?.active || account.owner !== event?.owner) return false;
    }
    if (details) {
      const { lumaId: ignored, ...fields } = details;
      if (ignored !== c.lumaId) fail("Luma event mismatch.");
      await ctx.db.patch("events", c.eventId, fields);
    }
    let scheduled = 0;
    for (const { encryptedLookup, lookupUserId, ...guest } of guests) {
      const existing = await ctx.db
        .query("lumaGuests")
        .withIndex("by_eventId_and_lumaGuestId", (q) =>
          q.eq("eventId", c.eventId).eq("lumaGuestId", guest.lumaGuestId),
        )
        .unique();
      let guestId;
      if (existing) {
        guestId = existing._id;
        await applyAttendance(ctx, existing, guest.status, guest.tickets);
        await ctx.db.patch("lumaGuests", existing._id, {
          ...guest,
          seenRun: run,
          ...(existing.emailHash !== guest.emailHash
            ? { claimHash: undefined, profilePhoto: undefined, photoDismissed: undefined, photoRequestedAt: undefined }
            : {}),
        });
      } else
        guestId = await ctx.db.insert("lumaGuests", {
          ...guest,
          eventId: c.eventId,
          seenRun: run,
        });
      const now = Date.now();
      if (lookupUserId && guest.status === "approved" &&
          (!existing?.photoRequestedAt || existing.emailHash !== guest.emailHash || now - existing.photoRequestedAt > 86400000)) {
        await ctx.db.patch("lumaGuests", guestId, { photoRequestedAt: now });
        await ctx.scheduler.runAfter(scheduled++ * 1500, internal.luma.lookupPhoto, {
          connectionId: id, guestId, userId: lookupUserId, encryptedLookup, name:guest.name, emailHash:guest.emailHash, requestedAt: now,
        });
      }
    }
    return true;
  },
});
export const finish = internalMutation({
  args: {
    id: v.id("lumaConnections"),
    run: v.string(),
    cursor: v.union(v.string(), v.null()),
  },
  returns: v.null(),
  handler: async (ctx, { id, run, cursor }) => {
    const c = await ctx.db.get("lumaConnections", id);
    if (!c || c.run !== run) return null;
    const page = await ctx.db
      .query("lumaGuests")
      .withIndex("by_eventId", (q) => q.eq("eventId", c.eventId))
      .paginate({ cursor, numItems: 100 });
    for (const guest of page.page)
      if (guest.seenRun !== run && guest.status !== "removed") {
        await applyAttendance(ctx, guest, "removed", 0);
        await ctx.db.patch("lumaGuests", guest._id, {
          status: "removed",
          claimHash: undefined,
        });
      }
    if (!page.isDone)
      await ctx.scheduler.runAfter(0, internal.lumaData.finish, {
        id,
        run,
        cursor: page.continueCursor,
      });
    else {
      await ctx.db.patch("lumaConnections", id, {
        run: undefined,
        lastSynced: Date.now(),
        error: undefined,
      });
      if (c.rerun)
        await ctx.runMutation(internal.lumaData.queue, {
          lumaId: c.lumaId,
          accountId: c.accountId,
        });
    }
    return null;
  },
});
export const syncFailed = internalMutation({
  args: { id: v.id("lumaConnections"), run: v.string() },
  returns: v.null(),
  handler: async (ctx, { id, run }) => {
    const c = await ctx.db.get("lumaConnections", id);
    if (c?.run === run)
      await ctx.db.patch("lumaConnections", id, {
        run: undefined,
        error:
          "Luma sync needs attention. Check the calendar connection and try Sync now.",
      });
    return null;
  },
});
export const hostRoster = query({
  args: { slug: v.string(), paginationOpts: paginationOptsValidator },
  returns: paginationResultValidator(v.object({
    id: v.id("lumaGuests"), name: v.string(), status: v.string(),
    characterId: v.optional(v.id("characterPortraits")), profilePhoto: v.optional(v.string()), photoId: v.optional(v.id("guestPhotos")),
    alpaca: v.union(v.string(), v.null()), dish: v.union(v.string(), v.null()),
  })),
  handler: async (ctx, { slug, paginationOpts }) => {
    const event = await owned(ctx, slug);
    const guests = await ctx.db.query("lumaGuests")
      .withIndex("by_eventId", q => q.eq("eventId", event._id))
      .paginate({ ...paginationOpts, numItems: Math.min(50, paginationOpts.numItems) });
    const current = guests.page.filter(guest => guest.status !== "removed");
    const page = await Promise.all(current.map(async guest => {
      const card = guest.status === "approved"
        ? await findGuestReply(ctx, event._id, "luma|" + guest.lumaGuestId)
        : null;
      return { id: guest._id, name: guest.name, status: guest.status,
        profilePhoto: guest.status === "approved" && !guest.photoDismissed && !card?.person.photoId ? guest.profilePhoto : undefined, photoId: card?.person.photoId, characterId: card?.person.characterId,
        alpaca: card?.person.character || card?.person.avatar || null, dish: card?.dish || null };
    }));
    return { ...guests, page };
  },
});

export const status = query({
  args: { slug: v.string() },
  returns: v.union(
    v.null(),
    v.object({
      syncing: v.boolean(),
      periodic: v.boolean(),
      lastSynced: v.union(v.number(), v.null()),
      webhookAt: v.union(v.number(), v.null()),
      error: v.union(v.string(), v.null()),
    }),
  ),
  handler: async (ctx, { slug }) => {
    const event = await owned(ctx, slug);
    const c = await ctx.db
      .query("lumaConnections")
      .withIndex("by_eventId", (q) => q.eq("eventId", event._id))
      .unique();
    const account =
      c?.accountId && (await ctx.db.get("lumaAccounts", c.accountId));
    return c
      ? {
          periodic: !!account && account.kind === "oauth" && account.active,
          syncing: !!c.run,
          lastSynced: c.lastSynced ?? null,
          webhookAt: c.webhookAt ?? null,
          error: c.error ?? null,
        }
      : null;
  },
});

export const issueCode = internalMutation({
  args: {
    slug: v.string(),
    emailHash: v.string(),
    codeHash: v.string(),
    requestHash: v.string(),
  },
  returns: v.boolean(),
  handler: async (ctx, a) => {
    const event = await bySlug(ctx, a.slug);
    if (!event?.luma || event.lumaCanceled || !(await lumaEnabled(ctx, event)))
      return false;
    // Return rather than throw on a rejected limit so consumed rate-limit state commits.
    const global = await limits.limit(ctx, "lumaEventEmail", {
      key: event._id,
    });
    if (!global.ok) return false;
    const perEmail = await limits.limit(ctx, "lumaEmail", {
      key: event._id + a.emailHash,
    });
    if (!perEmail.ok) return false;
    const matches = await ctx.db
      .query("lumaGuests")
      .withIndex("by_eventId_and_emailHash", (q) =>
        q.eq("eventId", event._id).eq("emailHash", a.emailHash),
      )
      .take(2);
    if (matches.length !== 1 || matches[0].status !== "approved") return false;
    const old = await ctx.db
      .query("lumaCodes")
      .withIndex("by_eventId_and_emailHash", (q) =>
        q.eq("eventId", event._id).eq("emailHash", a.emailHash),
      )
      .unique();
    const values = {
      eventId: event._id,
      emailHash: a.emailHash,
      codeHash: a.codeHash,
      requestHash: a.requestHash,
      expires: Date.now() + 10 * MINUTE,
      attempts: 0,
    };
    if (old) await ctx.db.replace("lumaCodes", old._id, values);
    else await ctx.db.insert("lumaCodes", values);
    return true;
  },
});
export const verifyCode = mutation({
  args: {
    slug: v.string(),
    email: v.string(),
    code: v.string(),
    requestKey: v.string(),
    key: v.string(),
  },
  returns: v.boolean(),
  handler: async (ctx, a) => {
    if (
      a.email.length > 254 ||
      !/^\d{6}$/.test(a.code) ||
      !/^[a-f0-9]{64}$/.test(a.requestKey) ||
      !/^[a-f0-9]{64}$/.test(a.key)
    )
      return false;
    const event = await bySlug(ctx, a.slug);
    if (!event?.luma || event.lumaCanceled || !(await lumaEnabled(ctx, event)))
      return false;
    const emailHash = await digest(a.email.trim().toLowerCase());
    const row = await ctx.db
      .query("lumaCodes")
      .withIndex("by_eventId_and_emailHash", (q) =>
        q.eq("eventId", event._id).eq("emailHash", emailHash),
      )
      .unique();
    if (
      !row ||
      row.expires < Date.now() ||
      row.attempts >= 5 ||
      row.requestHash !== (await hashKey(a.requestKey))
    )
      return false;
    await ctx.db.patch("lumaCodes", row._id, { attempts: row.attempts + 1 });
    if (
      row.codeHash !==
      (await digest(`${a.slug}|${emailHash}|${row.requestHash}|${a.code}`))
    )
      return false;
    const guests = await ctx.db
      .query("lumaGuests")
      .withIndex("by_eventId_and_emailHash", (q) =>
        q.eq("eventId", event._id).eq("emailHash", emailHash),
      )
      .take(2);
    if (guests.length !== 1 || guests[0].status !== "approved") return false;
    await ctx.db.patch("lumaGuests", guests[0]._id, {
      claimHash: await hashKey(a.key),
    });
    await ctx.db.delete("lumaCodes", row._id);
    return true;
  },
});
export const myCard = query({
  args: { slug: v.string(), key: v.string() },
  returns: v.union(
    v.null(),
    v.object({
      name: v.string(),
      profilePhoto: v.optional(v.string()),
      plus: v.boolean(),
      reply: v.union(
        v.null(),
        v.object({ ...replyFields, needsLink: v.boolean() }),
      ),
    }),
  ),
  handler: async (ctx, { slug, key }) => {
    const event = await bySlug(ctx, slug);
    const guest = event && (await lumaGuest(ctx, event, key));
    if (!event || !guest) return null;
    const reply = await findGuestReply(
      ctx,
      event._id,
      "luma|" + guest.lumaGuestId,
    );
    return {
      name: guest.name,
      profilePhoto: guest.photoDismissed ? undefined : guest.profilePhoto,
      plus: guest.tickets >= 2 && event.plus,
      reply: reply
        ? {
            person: reply.person,
            companion: reply.companion,
            going: reply.going,
            dish: reply.dish,
            category: reply.category,
            needsLink: false,
          }
        : null,
    };
  },
});
export const saveCard = mutation({
  args: { slug: v.string(), key: v.string(), ...replyFields, ...photoChanges, useLumaPhoto: v.optional(v.boolean()) },
  returns: v.null(),
  handler: async (ctx, a) => {
    const event = await bySlug(ctx, a.slug);
    const guest = event && (await lumaGuest(ctx, event, a.key));
    if (!event || !guest)
      fail("Verify the email for your approved Luma RSVP to save your card.");
    if (a.companion && guest.tickets < 2)
      fail("Add your extra ticket on Luma before making a plus-one card.");
    await saveGuestReply(ctx, event, "luma|" + guest.lumaGuestId, {
      ...a,
      going: true,
      person: { ...a.person, name: guest.name },
    }, undefined, a.useLumaPhoto && !guest.photoDismissed ? guest.profilePhoto : undefined);
    if (a.guestPhoto === null) await ctx.db.patch("lumaGuests",guest._id,{photoDismissed:true});
    return null;
  },
});

export const storeProfilePhoto = internalMutation({
  args: { guestId: v.id("lumaGuests"), emailHash: v.string(), requestedAt: v.number(), photo: v.union(v.string(),v.null()) },
  returns: v.null(),
  handler: async (ctx, a) => {
    const guest = await ctx.db.get("lumaGuests", a.guestId);
    if (guest?.status === "approved" && guest.emailHash === a.emailHash && guest.photoRequestedAt === a.requestedAt)
      await ctx.db.patch("lumaGuests", guest._id, { profilePhoto: a.photo ?? undefined });
    return null;
  },
});
