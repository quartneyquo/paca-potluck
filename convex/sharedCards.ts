import { v } from "convex/values";
import { mutation, query } from "./_generated/server";
import { bySlug, fail, owned, photoChanges, replyFields } from "./model";
import { findGuestReply, hashKey, saveGuestReply } from "./replyModel";

export const setOpen = mutation({
  args: { slug: v.string(), open: v.boolean() },
  returns: v.null(),
  handler: async (ctx, { slug, open }) => {
    const event = await owned(ctx, slug);
    if (!event.partiful)
      fail("Open a Partiful-linked potluck to share this link.");
    await ctx.db.patch("events", event._id, { sharedCardsOpen: open });
    return null;
  },
});

export const myCard = query({
  args: { slug: v.string(), key: v.string() },
  returns: v.union(
    v.null(),
    v.object({ ...replyFields, needsLink: v.boolean() }),
  ),
  handler: async (ctx, { slug, key }) => {
    const event = await bySlug(ctx, slug);
    if (!event?.partiful || !/^[a-f0-9]{64}$/.test(key)) return null;
    const account = "shared-card|" + (await hashKey(key));
    const row = await findGuestReply(ctx, event._id, account);
    if (!row) return null;
    const { person, companion, going, dish, category } = row;
    return { person, companion, going, dish, category, needsLink: false };
  },
});

export const save = mutation({
  args: {
    slug: v.string(),
    key: v.string(),
    create: v.boolean(),
    ...replyFields,
    ...photoChanges,
  },
  returns: v.null(),
  handler: async (ctx, a) => {
    const event = await bySlug(ctx, a.slug);
    if (!event?.partiful) fail("This potluck link is unavailable.");
    const account = "shared-card|" + (await hashKey(a.key));
    const existing = await findGuestReply(ctx, event._id, account);
    if (!existing && !a.create)
      fail("Open your saved private edit link to change your card.");
    if (!existing && !event.sharedCardsOpen)
      fail("Your host has closed new place cards.");
    await saveGuestReply(ctx, event, account, a);
    return null;
  },
});
