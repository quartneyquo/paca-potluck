import { v } from "convex/values";
import {
  internalAction,
  internalMutation,
  internalQuery,
  query,
  type MutationCtx,
  type QueryCtx,
} from "./_generated/server";
import { internal } from "./_generated/api";
import type { Doc, Id } from "./_generated/dataModel";
import { bySlug } from "./model";
import { canReadLuma } from "./lumaModel";
import { checkPrice, submitImage, readImage } from "./gmiProvider";

export const configure = internalMutation({
  args: { slug: v.string(), enabled: v.boolean() },
  handler: async (ctx, { slug, enabled }) => {
    const event = await bySlug(ctx, slug);
    if (!event || event.lumaCanceled) throw Error("Event unavailable");
    await ctx.db.patch(event._id, { characterPortraitsEnabled: enabled });
  },
});

export async function saveCharacter(
  ctx: MutationCtx,
  eventId: Id<"events">,
  replyId: Id<"replies">,
  slot: "person" | "companion",
  description: string | undefined,
  previous: Id<"characterPortraits"> | undefined,
) {
  const old = previous ? await ctx.db.get(previous) : null;
  if (old && old.description === description) return old._id;
  if (old) {
    if (old.image) await ctx.storage.delete(old.image);
    await ctx.db.delete(old._id);
  }
  if (!description) return undefined;
  const event = await ctx.db.get(eventId);
  const funded =
    !!event &&
    !event.lumaCanceled &&
    !!process.env.GMI_API_KEY &&
    event.characterPortraitsEnabled;
  const id = await ctx.db.insert("characterPortraits", {
    eventId,
    replyId,
    slot,
    description,
    started: Date.now(),
    state: funded ? "submitting" : "unfunded",
  });
  if (funded) {
    await ctx.db.patch(eventId, {
      portraitsUsed: (event.portraitsUsed ?? 0) + 1,
    });
    await ctx.scheduler.runAfter(0, internal.characters.render, { id });
  }
  return id;
}

async function current(
  ctx: Pick<QueryCtx, "db">,
  id: Id<"characterPortraits">,
) {
  const portrait = await ctx.db.get(id);
  if (!portrait) return null;
  const event = await ctx.db.get(portrait.eventId);
  const reply = await ctx.db.get(portrait.replyId);
  return event &&
    !event.lumaCanceled &&
    reply?.going &&
    reply[portrait.slot]?.characterId === id
    ? portrait
    : null;
}
export const view = query({
  args: {
    slug: v.string(),
    id: v.id("characterPortraits"),
    lumaKey: v.optional(v.string()),
  },
  handler: async (ctx, { slug, id, lumaKey }) => {
    const event = await bySlug(ctx, slug);
    if (!event || !(await canReadLuma(ctx, event, lumaKey))) return null;
    const p = await current(ctx, id);
    if (!p || p.eventId !== event._id) return null;
    return {
      state: p.state,
      url: p.image ? await ctx.storage.getUrl(p.image) : null,
    };
  },
});
export const job = internalQuery({
  args: { id: v.id("characterPortraits") },
  handler: async (ctx, { id }): Promise<Doc<"characterPortraits"> | null> =>
    current(ctx, id),
});
export const advance = internalMutation({
  args: {
    id: v.id("characterPortraits"),
    state: v.union(
      v.literal("queued"),
      v.literal("processing"),
      v.literal("ready"),
      v.literal("failed"),
    ),
    requestId: v.optional(v.string()),
    image: v.optional(v.id("_storage")),
    unsubmitted: v.optional(v.boolean()),
    delay: v.optional(v.number()),
  },
  handler: async (ctx, a): Promise<boolean> => {
    const p = await current(ctx, a.id);
    if (!p || ["failed", "ready", "unfunded"].includes(p.state)) return false;
    if (a.unsubmitted) {
      const event = await ctx.db.get(p.eventId);
      if (event)
        await ctx.db.patch(event._id, {
          portraitsUsed: Math.max(0, (event.portraitsUsed ?? 0) - 1),
        });
    }
    const state =
      p.state === "processing" && a.state === "queued" ? "processing" : a.state;
    await ctx.db.patch(a.id, {
      state,
      requestId: a.requestId ?? p.requestId,
      image: a.image,
    });
    if (state === "queued" || state === "processing")
      await ctx.scheduler.runAfter(
        a.delay ?? 6000,
        internal.characters.render,
        { id: a.id },
      );
    return true;
  },
});
export const render = internalAction({
  args: { id: v.id("characterPortraits") },
  handler: async (ctx, { id }): Promise<void> => {
    const p = await ctx.runQuery(internal.characters.job, { id });
    if (!p || ["ready", "failed", "unfunded"].includes(p.state)) return;
    if (!p.requestId) {
      try {
        await checkPrice();
      } catch {
        await ctx.runMutation(internal.characters.advance, {
          id,
          state: "failed",
          unsubmitted: true,
        });
        return;
      }
      let requestId: string;
      try {
        const prompt =
          "One original square potluck character portrait, face and shoulders centered. Match the reference’s soft gouache, rounded shapes and rosy cheeks. Use the species or person described by the guest. Plain ivory background, no text. Character description: " +
          JSON.stringify(p.description);
        requestId = await submitImage(prompt, "1:1");
      } catch {
        await ctx.runMutation(internal.characters.advance, {
          id,
          state: "failed",
        });
        return;
      }
      await ctx.runMutation(internal.characters.advance, {
        id,
        state: "queued",
        requestId,
      });
      return;
    }
    if (Date.now() - p.started > 48 * 60 * 60_000) {
      await ctx.runMutation(internal.characters.advance, {
        id,
        state: "failed",
      });
      return;
    }
    let image: Id<"_storage">;
    try {
      const result = await readImage(p.requestId);
      if (result.state !== "ready") {
        await ctx.runMutation(internal.characters.advance, {
          id,
          state: result.state,
          delay: Date.now() - p.started > 600_000 ? 120_000 : 8000,
        });
        return;
      }
      image = await ctx.storage.store(result.blob);
    } catch {
      await ctx.runMutation(internal.characters.advance, {
        id,
        state: p.state === "processing" ? "processing" : "queued",
        delay: 60_000,
      });
      return;
    }
    let attached = false;
    try {
      attached = await ctx.runMutation(internal.characters.advance, {
        id,
        state: "ready",
        image,
      });
    } finally {
      if (!attached) await ctx.storage.delete(image);
    }
  },
});
