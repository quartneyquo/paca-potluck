import { v } from "convex/values";
import { query } from "./_generated/server";
import { bySlug } from "./model";
import { canReadLuma } from "./lumaModel";

export const portrait = query({
  args: {
    slug: v.string(),
    id: v.id("guestPhotos"),
    lumaKey: v.optional(v.string()),
  },
  returns: v.union(v.string(), v.null()),
  handler: async (ctx, { slug, id, lumaKey }) => {
    const event = await bySlug(ctx, slug);
    if (
      !event ||
      event.lumaCanceled ||
      !(await canReadLuma(ctx, event, lumaKey))
    )
      return null;
    const photo = await ctx.db.get("guestPhotos", id);
    if (!photo || photo.eventId !== event._id) return null;
    const reply = await ctx.db.get("replies", photo.replyId);
    if (
      !reply?.going ||
      (reply.person.photoId !== id && reply.companion?.photoId !== id)
    )
      return null;
    return photo.jpeg ?? photo.lumaUrl ?? null;
  },
});
