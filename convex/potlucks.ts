import { partifulLink, partifulImage } from "../lib/partiful";
import { findGuestReply, saveGuestReply } from "./replyModel";
import { canReadLuma } from "./lumaModel";
import {
  mutation,
  query,
  internalMutation,
  internalQuery,
} from "./_generated/server";
import { v } from "convex/values";
import {
  bySlug,
  clean,
  eventFields,
  fail,
  guestIdentity,
  hostId,
  owned,
  photoChanges,
  replyFields,
  user,
} from "./model";

export const saveEvent = mutation({
  args: {
    ...eventFields,
    linkedCover: v.optional(v.string()),
    slug: v.string(),
    create: v.boolean(),
  },
  handler: async (ctx, a) => {
    const owner = await user(ctx);
    if (!/^[a-f0-9]{32}$/.test(a.slug)) fail("Invalid invitation.");
    const existing = await bySlug(ctx, a.slug);
    if (existing && existing.owner !== owner)
      fail("Only the host can edit this event.");
    if (existing?.luma)
      fail("Edit event details on Luma, then sync your potluck.");
    if (!a.create && !existing) fail("Invitation not found.");
    if (a.create && existing) return existing.slug;
    const partiful = partifulLink(a.partiful);
    if (a.partiful.trim() && !partiful)
      fail("Use a partiful.com/e/ event link.");
    const title =
      clean(a.title, 90, "the event name", !partiful) || "Partiful potluck";
    const hostName = clean(a.hostName, 60, "the host name", !partiful);
    const sameLink = existing && partiful === partifulLink(existing.partiful);
    const linkedCover = partiful
      ? partifulImage(a.linkedCover ?? (sameLink ? existing.linkedCover : ""))
      : "";
    const address = clean(a.address, 250, "the address", !partiful);
    if (
      (!partiful || a.when) &&
      (!/^\d{4}-\d{2}-\d{2}T\d{2}:\d{2}$/.test(a.when) ||
        !Number.isFinite(Date.parse(a.when + "Z")))
    )
      fail("Check the event date and time.");
    if (
      existing &&
      !sameLink &&
      (existing.cards ||
        existing.sharedCardsOpen ||
        (await ctx.db
          .query("partifulSeats")
          .withIndex("by_eventId", (q) => q.eq("eventId", existing._id))
          .first()))
    )
      fail(
        "Keep the same invitation after adding guests or receiving place cards.",
      );
    if (existing?.plus && !a.plus && existing.cards)
      fail("Keep plus-ones open after guests start responding.");
    const values = {
      title,
      hostName,
      address,
      description: clean(a.description, 1200, "the invitation note"),
      when: a.when,
      plus: a.plus,
      partiful,
      linkedCover: linkedCover || undefined,
      theme: a.theme,
    };
    if (existing) await ctx.db.patch("events", existing._id, values);
    else
      await ctx.db.insert("events", {
        ...values,
        owner,
        slug: a.slug,
        count: 0,
        cards: 0,
      });
    return a.slug;
  },
});
export const mine = query({
  args: {},
  handler: async (ctx) => {
    const owner = await user(ctx);
    const rows = await ctx.db
      .query("events")
      .withIndex("by_owner", (q) => q.eq("owner", owner))
      .order("desc")
      .take(100);
    return rows.map(({ title, slug, when, partiful, luma, count, theme }) => ({
      title,
      slug,
      when,
      partiful,
      luma,
      count,
      theme,
    }));
  },
});
export const invite = query({
  args: { slug: v.string(), lumaKey: v.optional(v.string()) },
  handler: async (ctx, { slug, lumaKey }) => {
    const e = await bySlug(ctx, slug);
    if (!e) return null;
    const { owner, cover } = e;
    const me = await hostId(ctx);
    const lumaVerified = await canReadLuma(ctx, e, lumaKey);
    return {
      slug: e.slug,
      title: e.title,
      hostName: e.hostName,
      when: e.when,
      theme: e.theme,
      plus: e.plus,
      partiful: e.partiful,
      luma: e.luma,
      lumaCanceled: e.lumaCanceled,
      sharedCardsOpen: e.sharedCardsOpen,
      characterPortraitsEnabled: e.characterPortraitsEnabled,
      address: lumaVerified ? e.address : "",
      description: lumaVerified ? e.description : "",
      linkedCover: lumaVerified ? e.linkedCover : undefined,
      count: lumaVerified ? e.count : 0,
      cards: lumaVerified ? e.cards : 0,
      lumaVerified,
      isHost: me === owner,
      sourceLocked:
        !!e.luma ||
        !!e.cards ||
        !!e.sharedCardsOpen ||
        !!(
          me === owner &&
          e.partiful &&
          (await ctx.db
            .query("partifulSeats")
            .withIndex("by_eventId", (q) => q.eq("eventId", e._id))
            .first())
        ),
      coverUrl: cover && lumaVerified ? await ctx.storage.getUrl(cover) : null,
      canGenerate:
        !!process.env.GMI_API_KEY &&
        !!me &&
        me === owner &&
        me === process.env.GMI_HOST_USER_ID,
    };
  },
});
export const table = query({
  args: { slug: v.string(), lumaKey: v.optional(v.string()) },
  handler: async (ctx, { slug, lumaKey }) => {
    const e = await bySlug(ctx, slug);
    if (!e) return [];
    if (e.lumaCanceled || !(await canReadLuma(ctx, e, lumaKey))) return [];
    const rows = await ctx.db
      .query("replies")
      .withIndex("by_eventId", (q) => q.eq("eventId", e._id))
      .take(251);
    const me = await hostId(ctx);
    return rows
      .filter((r) => r.going || me === e.owner)
      .map(({ _id, person, companion, going, dish, category }) => ({
        id: _id,
        person,
        companion,
        going,
        dish,
        category,
      }));
  },
});
export const myReply = query({
  args: { slug: v.string(), key: v.optional(v.string()) },
  handler: async (ctx, { slug, key }) => {
    const identity = await guestIdentity(ctx);
    const event = await bySlug(ctx, slug);
    if (!event) return null;
    const row = await findGuestReply(
      ctx,
      event._id,
      identity.tokenIdentifier,
      key,
    );
    if (!row) return null;
    const { person, companion, going, dish, category } = row;
    return {
      person,
      companion,
      going,
      dish,
      category,
      needsLink: !row.guestAccount,
    };
  },
});

export const saveVerifiedReply = internalMutation({
  args: {
    slug: v.string(),
    key: v.optional(v.string()),
    ...replyFields,
    ...photoChanges,
  },
  handler: async (ctx, a) => {
    const { tokenIdentifier: guestAccount } = await guestIdentity(ctx);
    const event = await bySlug(ctx, a.slug);
    if (!event) fail("Invitation not found.");
    if (event.luma)
      fail("Use your verified Luma place-card link to save your dish.");
    await saveGuestReply(ctx, event, guestAccount, a, a.key);
  },
});
export const checkHost = internalQuery({
  args: { slug: v.string() },
  handler: async (ctx, { slug }) => {
    await owned(ctx, slug);
    return true;
  },
});
export const setCover = internalMutation({
  args: { slug: v.string(), cover: v.id("_storage") },
  handler: async (ctx, { slug, cover }) => {
    const e = await owned(ctx, slug);
    await ctx.db.patch("events", e._id, { cover });
    if (e.cover) await ctx.storage.delete(e.cover);
  },
});
export const clearCover = mutation({
  args: { slug: v.string() },
  handler: async (ctx, { slug }) => {
    const e = await owned(ctx, slug);
    if (e.cover) {
      await ctx.db.patch("events", e._id, { cover: undefined });
      await ctx.storage.delete(e.cover);
    }
  },
});
