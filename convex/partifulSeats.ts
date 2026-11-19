import { v } from "convex/values";
import { mutation, query, type QueryCtx } from "./_generated/server";
import { bySlug, clean, fail, owned, photoChanges, replyFields } from "./model";
import { findGuestReply, saveGuestReply } from "./replyModel";

async function linkedHost(ctx: QueryCtx, slug: string) {
  const event = await owned(ctx, slug);
  if (!event.partiful)
    fail("Open a Partiful-linked potluck to manage guest links.");
  return event;
}

export const roster = query({
  args: { slug: v.string() },
  handler: async (ctx, { slug }) => {
    const event = await linkedHost(ctx, slug);
    const seats = await ctx.db
      .query("partifulSeats")
      .withIndex("by_eventId", (q) => q.eq("eventId", event._id))
      .take(250);
    return seats.map((s) => ({
      id: s._id,
      name: s.name,
      active: !!s.token,
      saved: s.saved,
    }));
  },
});

export const addGuests = mutation({
  args: {
    slug: v.string(),
    guests: v.array(v.object({ name: v.string(), rosterKey: v.string() })),
  },
  handler: async (ctx, { slug, guests }) => {
    const event = await linkedHost(ctx, slug);
    if (!guests.length || guests.length > 250)
      fail("Add between 1 and 250 confirmed guests.");
    const seats = await ctx.db
      .query("partifulSeats")
      .withIndex("by_eventId", (q) => q.eq("eventId", event._id))
      .take(250);
    const known = new Set(seats.map((s) => s.rosterKey));
    let added = 0;
    for (const guest of guests) {
      const name = clean(guest.name, 60, "the guest name", true);
      const rosterKey = clean(
        guest.rosterKey,
        300,
        "the guest reference",
        true,
      );
      if (known.has(rosterKey)) continue;
      if (known.size >= 250) fail("This table holds up to 250 guest links.");
      await ctx.db.insert("partifulSeats", {
        eventId: event._id,
        rosterKey,
        name,
        saved: false,
      });
      known.add(rosterKey);
      added++;
    }
    return added;
  },
});

// A host can re-copy a link. Keep its secret out of roster and invitation queries.
export const personalLink = mutation({
  args: {
    slug: v.string(),
    seatId: v.id("partifulSeats"),
    candidate: v.string(),
  },
  handler: async (ctx, { slug, seatId, candidate }) => {
    const event = await linkedHost(ctx, slug);
    const seat = await ctx.db.get("partifulSeats", seatId);
    if (!seat || seat.eventId !== event._id) fail("Guest not found.");
    if (seat.token) return seat.token;
    if (!/^[a-f0-9]{64}$/.test(candidate)) fail("Try creating the link again.");
    const collision = await ctx.db
      .query("partifulSeats")
      .withIndex("by_eventId_and_token", (q) =>
        q.eq("eventId", event._id).eq("token", candidate),
      )
      .first();
    if (collision) fail("Try creating the link again.");
    await ctx.db.patch("partifulSeats", seatId, { token: candidate });
    return candidate;
  },
});

export const disableLink = mutation({
  args: { slug: v.string(), seatId: v.id("partifulSeats") },
  handler: async (ctx, { slug, seatId }) => {
    const event = await linkedHost(ctx, slug);
    const seat = await ctx.db.get("partifulSeats", seatId);
    if (!seat || seat.eventId !== event._id) fail("Guest not found.");
    await ctx.db.patch("partifulSeats", seatId, { token: undefined });
  },
});

async function resolve(ctx: QueryCtx, slug: string, token: string) {
  if (!/^[a-f0-9]{64}$/.test(token)) return null;
  const event = await bySlug(ctx, slug);
  if (!event?.partiful) return null;
  const seat = await ctx.db
    .query("partifulSeats")
    .withIndex("by_eventId_and_token", (q) =>
      q.eq("eventId", event._id).eq("token", token),
    )
    .unique();
  return seat
    ? { event, seat, guestAccount: "partiful-seat|" + seat._id }
    : null;
}

export const placeCard = query({
  args: { slug: v.string(), token: v.string() },
  handler: async (ctx, { slug, token }) => {
    const access = await resolve(ctx, slug, token);
    if (!access) return null;
    const reply = await findGuestReply(
      ctx,
      access.event._id,
      access.guestAccount,
    );
    return {
      name: access.seat.name,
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

export const savePlaceCard = mutation({
  args: {
    slug: v.string(),
    token: v.string(),
    ...replyFields,
    ...photoChanges,
  },
  handler: async (ctx, a) => {
    const access = await resolve(ctx, a.slug, a.token);
    if (!access) fail("Ask your host for a new personal place-card link.");
    await saveGuestReply(ctx, access.event, access.guestAccount, {
      ...a,
      person: { ...a.person, name: access.seat.name },
    });
    if (!access.seat.saved)
      await ctx.db.patch("partifulSeats", access.seat._id, { saved: true });
  },
});
