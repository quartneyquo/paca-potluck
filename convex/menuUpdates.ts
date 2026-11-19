import { v } from "convex/values";
import { internal } from "./_generated/api";
import {
  internalMutation,
  query,
  type MutationCtx,
  type QueryCtx,
} from "./_generated/server";
import type { Doc, Id } from "./_generated/dataModel";
import { bySlug, hostId } from "./model";
import { canReadLuma } from "./lumaModel";
import { illustrationPlan, menuSnapshot } from "../lib/menu";

const delay = 120_000;
async function record(ctx: Pick<QueryCtx, "db">, eventId: Id<"events">) {
  return ctx.db
    .query("menuArt")
    .withIndex("by_eventId", (q) => q.eq("eventId", eventId))
    .unique();
}
async function snapshot(ctx: MutationCtx, event: Doc<"events">) {
  const rows = await ctx.db
    .query("replies")
    .withIndex("by_eventId", (q) => q.eq("eventId", event._id))
    .take(251);
  return menuSnapshot(event, rows);
}

export async function queueMenuUpdate(ctx: MutationCtx, event: Doc<"events">) {
  const art = await record(ctx, event._id);
  if (!art?.automatic || event.lumaCanceled) return;
  const due = Date.now() + delay;
  // The outstanding wake-up follows the deadline if more guests edit their dishes.
  if (!art.automatic.due && !art.job)
    await ctx.scheduler.runAt(due, internal.menuUpdates.start, {
      eventId: event._id,
    });
  await ctx.db.patch(art._id, { automatic: { ...art.automatic, due } });
}

// Only the deployment operator can allocate the platform's GMI budget.
export const enable = internalMutation({
  args: { slug: v.string(), limit: v.number() },
  handler: async (ctx, { slug, limit }) => {
    const event = await bySlug(ctx, slug);
    if (
      !event ||
      event.lumaCanceled ||
      !Number.isSafeInteger(limit) ||
      limit < 1
    )
      throw Error("Invalid event or allowance.");
    const art = await record(ctx, event._id);
    if (art?.job && !art.job.automatic)
      throw Error("Resolve the existing illustration request first.");
    const automatic = { used: 0, ...art?.automatic, limit };
    if (art) await ctx.db.patch(art._id, { automatic });
    else await ctx.db.insert("menuArt", { eventId: event._id, automatic });
    await queueMenuUpdate(ctx, event);
  },
});

export const status = query({
  args: { slug: v.string(), lumaKey: v.optional(v.string()) },
  handler: async (ctx, { slug, lumaKey }) => {
    const event = await bySlug(ctx, slug);
    if (
      !event ||
      event.lumaCanceled ||
      !(await canReadLuma(ctx, event, lumaKey))
    )
      return null;
    const art = await record(ctx, event._id);
    if (!art?.automatic) return null;
    const host = (await hostId(ctx)) === event.owner;
    const { due, used, limit, notice } = art.automatic;
    let message = "";
    if (art.job?.automatic)
      message = art.job.processing
        ? "GMI is painting your menu."
        : art.job.requestId
          ? "Queued at GMI."
          : "Sending the menu to GMI…";
    else if (host && notice) message = notice;
    else if (host && !process.env.GMI_API_KEY)
      message = "Automatic illustrations are waiting for Paca’s GMI API key.";
    else if (host && used >= limit)
      message = "This event has used its automatic illustration allowance.";
    else if (due && process.env.GMI_API_KEY && used < limit)
      message = "Gathering dish changes for the next illustration…";
    else if (host)
      message = "Menu illustrations update automatically when dishes change.";
    return { message };
  },
});

export const start = internalMutation({
  args: { eventId: v.id("events") },
  handler: async (ctx, { eventId }) => {
    const event = await ctx.db.get(eventId);
    const art = await record(ctx, eventId);
    if (!event || event.lumaCanceled || !art?.automatic?.due || art.job) return;
    const auto = art.automatic;
    if (auto.due! > Date.now()) {
      await ctx.scheduler.runAt(auto.due!, internal.menuUpdates.start, {
        eventId,
      });
      return;
    }
    const menu = await snapshot(ctx, event);
    const idle = { ...auto, due: undefined };
    if (
      !menu.names.length ||
      art.imageKey === menu.key ||
      art.imageKey === menu.legacyKey ||
      auto.used >= auto.limit ||
      auto.failedKey === menu.key
    ) {
      await ctx.db.patch(art._id, { automatic: idle });
      return;
    }
    if (!process.env.GMI_API_KEY) {
      const due = Date.now() + 15 * 60_000;
      await ctx.db.patch(art._id, { automatic: { ...auto, due } });
      await ctx.scheduler.runAt(due, internal.menuUpdates.start, { eventId });
      return;
    }
    const attempt = crypto.randomUUID();
    await ctx.db.patch(art._id, {
      automatic: {
        ...idle,
        used: auto.used + 1,
        failedKey: undefined,
        notice: undefined,
      },
      job: { automatic: true, key: menu.key, attempt, started: Date.now() },
    });
    const { prompt } = illustrationPlan(event, menu.names);
    await ctx.scheduler.runAfter(0, internal.gmiImages.submit, {
      eventId,
      attempt,
      prompt,
    });
  },
});

export const update = internalMutation({
  args: {
    eventId: v.id("events"),
    attempt: v.string(),
    requestId: v.optional(v.string()),
    processing: v.optional(v.boolean()),
    image: v.optional(v.id("_storage")),
    error: v.optional(v.string()),
    unsubmitted: v.optional(v.boolean()),
    wait: v.optional(v.number()),
  },
  handler: async (ctx, a) => {
    const art = await record(ctx, a.eventId);
    if (!art?.automatic || !art.job?.automatic || art.job.attempt !== a.attempt)
      return false;
    const auto = art.automatic,
      job = art.job;
    if (a.error || a.image) {
      const event = await ctx.db.get(a.eventId);
      const current =
        event && !event.lumaCanceled ? await snapshot(ctx, event) : null;
      const matches = current?.key === job.key;
      if (a.image && matches) {
        await ctx.db.patch(art._id, { image: a.image, imageKey: job.key });
        if (art.image) await ctx.storage.delete(art.image);
      }
      // Catch up to edits that arrived during generation without publishing stale art.
      let due =
        current && !matches && current.names.length
          ? Math.max(Date.now(), auto.due ?? 0)
          : undefined;
      if (a.unsubmitted && matches) due = Date.now() + 30 * 60_000;
      await ctx.db.patch(art._id, {
        job: undefined,
        automatic: {
          ...auto,
          due,
          used: auto.used - Number(!!a.unsubmitted),
          failedKey: a.error && !a.unsubmitted ? job.key : undefined,
          notice: a.error,
        },
      });
      if (due)
        await ctx.scheduler.runAt(due, internal.menuUpdates.start, {
          eventId: a.eventId,
        });
      return !!(a.image && matches);
    }
    const requestId = job.requestId ?? a.requestId;
    if (!requestId || (a.requestId && a.requestId !== requestId)) return false;
    await ctx.db.patch(art._id, {
      job: {
        ...job,
        requestId,
        processing: !!job.processing || !!a.processing,
      },
    });
    await ctx.scheduler.runAfter(a.wait ?? 15_000, internal.gmiImages.poll, {
      eventId: a.eventId,
      attempt: a.attempt,
      requestId,
      started: job.started,
    });
    return true;
  },
});
