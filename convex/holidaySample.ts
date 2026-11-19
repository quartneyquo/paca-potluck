import { internalAction, internalMutation } from "./_generated/server";
import { internal } from "./_generated/api";
import { menuImage } from "./menuImage";
import { v } from "convex/values";
import { bySlug, fail } from "./model";
import { menuSnapshot } from "../lib/menu";
import { sampleSlug, sampleTable, sampleTitle } from "../lib/sampleMenu";

// Place a completed or pending provider order on its own sample table.
// Nothing is written to the source calendar or its potluck.
export const setUp = internalMutation({
  args: { sourceSlug: v.string(), requestId: v.string(), attempt: v.string() },
  handler: async (ctx, args) => {
    const source = await bySlug(ctx, args.sourceSlug);
    if (!source || !source.luma) fail("Choose the source holiday potluck.");
    const existing = await bySlug(ctx, sampleSlug);
    if (existing) {
      if (
        existing.owner !== source.owner ||
        existing.title !== sampleTitle ||
        existing.luma
      )
        fail("This sample link belongs to a different event.");
      return sampleSlug;
    }
    const event = { title: sampleTitle, theme: "winter" as const };
    const eventId = await ctx.db.insert("events", {
      ...event,
      slug: sampleSlug,
      owner: source.owner,
      hostName: "Paca Potluck",
      when: source.when,
      address: "",
      description: "Sample place cards and dishes for the holiday menu.",
      plus: false,
      partiful: "",
      count: sampleTable.length,
      cards: sampleTable.length,
    });
    const rows = sampleTable.map(({ person, dish, category }) => ({
      person,
      dish,
      category,
      going: true,
      companion: null,
      eventId,
    }));
    for (const row of rows) await ctx.db.insert("replies", row);
    await ctx.db.insert("menuArt", {
      eventId,
      job: {
        key: menuSnapshot(event, rows).key,
        attempt: args.attempt,
        requestId: args.requestId,
        started: Date.now(),
      },
    });
    return sampleSlug;
  },
});

// An operator can deliver a finished GMI result to the sample even if the host
// has closed the menu. The provider request must still be the one on this table.
export const receive = internalAction({
  args: { requestId: v.string(), mediaUrl: v.string() },
  handler: async (ctx, { requestId, mediaUrl }): Promise<boolean> => {
    const url = new URL(mediaUrl);
    if (url.protocol !== "https:" || url.username || url.password)
      fail("Invalid GMI media URL.");
    const response = await fetch(url.href, {
      redirect: "error",
      signal: AbortSignal.timeout(20000),
    });
    if (
      !response.ok ||
      Number(response.headers.get("content-length")) > 5_000_000
    )
      fail("Cannot read the GMI image.");
    const image = await ctx.storage.store(
      menuImage(await response.arrayBuffer()),
    );
    let attached = false;
    try {
      attached = await ctx.runMutation(internal.holidaySample.finish, {
        requestId,
        image,
      });
      return attached;
    } finally {
      if (!attached) await ctx.storage.delete(image);
    }
  },
});
export const finish = internalMutation({
  args: { requestId: v.string(), image: v.id("_storage") },
  handler: async (ctx, { requestId, image }) => {
    const event = await bySlug(ctx, sampleSlug);
    if (!event || event.luma || event.title !== sampleTitle) return false;
    const art = await ctx.db
      .query("menuArt")
      .withIndex("by_eventId", (q) => q.eq("eventId", event._id))
      .unique();
    if (!art?.job || art.job.requestId !== requestId) return false;
    await ctx.db.patch(art._id, {
      image,
      imageKey: art.job.key,
      job: undefined,
    });
    if (art.image) await ctx.storage.delete(art.image);
    return true;
  },
});
