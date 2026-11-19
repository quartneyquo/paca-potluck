import { action, internalMutation, mutation, query } from "./_generated/server";
import { internal } from "./_generated/api";
import { v } from "convex/values";
import { bySlug, fail, hostId, owned } from "./model";
import { menuImage } from "./menuImage";
import { menuSnapshot } from "../lib/menu";
import { canReadLuma } from "./lumaModel";
import type { QueryCtx } from "./_generated/server";
import type { Doc, Id } from "./_generated/dataModel";

async function record(ctx: Pick<QueryCtx, "db">, eventId: Id<"events">) {
  return ctx.db
    .query("menuArt")
    .withIndex("by_eventId", (q) => q.eq("eventId", eventId))
    .unique();
}
async function snapshot(ctx: Pick<QueryCtx, "db">, event: Doc<"events">) {
  const rows = await ctx.db
    .query("replies")
    .withIndex("by_eventId", (q) => q.eq("eventId", event._id))
    .take(251);
  return menuSnapshot(event, rows);
}
export const view = query({
  args: { slug: v.string(), lumaKey: v.optional(v.string()) },
  handler: async (ctx, { slug, lumaKey }) => {
    const e = await bySlug(ctx, slug);
    if (!e) return null;
    if (e.lumaCanceled || !(await canReadLuma(ctx, e, lumaKey))) return null;
    const art = await record(ctx, e._id);
    if (!art) return null;
    const host = (await hostId(ctx)) === e.owner;
    if (!host) {
      const current = await snapshot(ctx, e);
      const matches = (key: string | undefined) => key === current.key || key === current.legacyKey;
      if (!art.image || !matches(art.imageKey)) {
        if (!art.job || !matches(art.job.key)) return null;
        return { key: undefined, url: null, job: null, pending: true, processing: !!art.job.processing };
      }
    }
    return {
      key: art.imageKey,
      url: art.image ? await ctx.storage.getUrl(art.image) : null,
      job: host ? art.job : null,
      pending: !!art.job,
      processing: !!art.job?.processing,
    };
  },
});
export const reserve = mutation({
  args: { slug: v.string(), key: v.string(), attempt: v.string() },
  handler: async (ctx, { slug, key, attempt }) => {
    const e = await owned(ctx, slug),
      art = await record(ctx, e._id);
    const current = await snapshot(ctx, e);
    if (
      !current.names.length ||
      (key !== current.key && key !== current.legacyKey)
    )
      fail("The event or dishes changed. Review the current menu.");
    if (art?.automatic) fail("Paca updates this illustration automatically.");
    if (art?.imageKey === key || art?.imageKey === current.key)
      fail("This menu already has an illustration.");
    if (art?.job) fail("An illustration request is already in progress.");
    if (!/^[a-f0-9-]{36}$/.test(attempt)) fail("Invalid request.");
    const job = { key, attempt, started: Date.now() };
    if (art) await ctx.db.patch("menuArt", art._id, { job });
    else await ctx.db.insert("menuArt", { eventId: e._id, job });
  },
});
export const track = mutation({
  args: { slug: v.string(), attempt: v.string(), requestId: v.string() },
  handler: async (ctx, a) => {
    const e = await owned(ctx, a.slug),
      art = await record(ctx, e._id);
    if (
      !art?.job ||
      art.job.automatic ||
      art.job.attempt !== a.attempt ||
      !/^[a-zA-Z0-9_-]{1,128}$/.test(a.requestId)
    )
      fail("Unknown illustration request.");
    await ctx.db.patch("menuArt", art._id, {
      job: { ...art.job, requestId: a.requestId },
    });
  },
});
export const markProcessing = mutation({
  args: { slug: v.string(), requestId: v.string() },
  returns: v.null(),
  handler: async (ctx, { slug, requestId }) => {
    const event = await owned(ctx, slug);
    const art = await record(ctx, event._id);
    if (art?.job?.requestId === requestId && !art.job.automatic && !art.job.processing) {
      await ctx.db.patch("menuArt", art._id, { job: { ...art.job, processing: true } });
    }
    return null;
  },
});
export const finishAttempt = mutation({
  args: { slug: v.string(), attempt: v.string() },
  handler: async (ctx, a) => {
    const e = await owned(ctx, a.slug),
      art = await record(ctx, e._id);
    if (
      art?.job?.attempt === a.attempt &&
      !art.job.requestId &&
      Date.now() - art.job.started < 120_000
    )
      fail("Allow two minutes for GMI to return the request number.");
    if (art?.job?.automatic) fail("Paca manages this illustration automatically.");
    if (art?.job?.attempt === a.attempt)
      await ctx.db.patch("menuArt", art._id, { job: undefined });
  },
});
export const attach = internalMutation({
  args: { slug: v.string(), attempt: v.string(), image: v.id("_storage") },
  handler: async (ctx, a) => {
    const e = await owned(ctx, a.slug),
      art = await record(ctx, e._id);
    if (!art?.job || art.job.automatic || art.job.attempt !== a.attempt) return false;
    await ctx.db.patch("menuArt", art._id, {
      image: a.image,
      imageKey: art.job.key,
      job: undefined,
    });
    if (art.image) await ctx.storage.delete(art.image);
    return true;
  },
});
export const save = action({
  args: { slug: v.string(), attempt: v.string(), bytes: v.bytes() },
  handler: async (ctx, a): Promise<void> => {
    await ctx.runQuery(internal.potlucks.checkHost, { slug: a.slug });
    const image = await ctx.storage.store(menuImage(a.bytes));
    let attached = false;
    try {
      attached = await ctx.runMutation(internal.menuArt.attach, {
        slug: a.slug,
        attempt: a.attempt,
        image,
      });
    } finally {
      if (!attached) await ctx.storage.delete(image);
    }
  },
});
