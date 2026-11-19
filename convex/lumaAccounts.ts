import { v } from "convex/values";
import {
  internalMutation,
  internalQuery,
  mutation,
  query,
} from "./_generated/server";
import { user, fail } from "./model";
import schema from "./schema";
import { RateLimiter, MINUTE } from "@convex-dev/rate-limiter";
import { components } from "./_generated/api";
const limits = new RateLimiter(components.rateLimiter, {
  calendarConnect: {
    kind: "token bucket",
    rate: 3,
    period: MINUTE,
    capacity: 2,
  },
});
export const begin = internalMutation({
  args: {},
  returns: v.null(),
  handler: async (ctx) => {
    const owner = await user(ctx);
    await limits.limit(ctx, "calendarConnect", { key: owner, throws: true });
    return null;
  },
});
export const read = internalQuery({
  args: { id: v.id("lumaAccounts") },
  returns: v.union(v.null(), schema.doc("lumaAccounts")),
  handler: (ctx, { id }) => ctx.db.get("lumaAccounts", id),
});
export const mine = query({
  args: {},
  returns: v.array(
    v.object({
      id: v.id("lumaAccounts"),
      label: v.string(),
      active: v.boolean(),
      webhook: v.boolean(),
      kind: v.optional(v.literal("oauth")),
    }),
  ),
  handler: async (ctx) => {
    const owner = await user(ctx);
    return (
      await ctx.db
        .query("lumaAccounts")
        .withIndex("by_owner", (q) => q.eq("owner", owner))
        .take(50)
    ).map((a) => ({
      id: a._id,
      label: a.label,
      active: a.active,
      webhook: !!a.encryptedWebhook,
      ...(a.kind ? { kind: a.kind } : {}),
    }));
  },
});
export const store = internalMutation({
  args: {
    label: v.string(),
    fingerprint: v.string(),
    encryptedKey: v.string(),
  },
  returns: v.id("lumaAccounts"),
  handler: async (ctx, a) => {
    const owner = await user(ctx);
    const existing = await ctx.db
      .query("lumaAccounts")
      .withIndex("by_owner_and_fingerprint", (q) =>
        q.eq("owner", owner).eq("fingerprint", a.fingerprint),
      )
      .unique();
    if (existing) {
      await ctx.db.patch("lumaAccounts", existing._id, {
        label: a.label,
        encryptedKey: a.encryptedKey,
        active: true,
      });
      return existing._id;
    }
    const rows = await ctx.db
      .query("lumaAccounts")
      .withIndex("by_owner", (q) => q.eq("owner", owner))
      .take(50);
    if (rows.length >= 50)
      fail("Your account has reached its calendar connection limit.");
    return ctx.db.insert("lumaAccounts", { ...a, owner, active: true });
  },
});
export const setWebhook = internalMutation({
  args: {
    id: v.id("lumaAccounts"),
    encryptedWebhook: v.string(),
    webhookId: v.string(),
  },
  returns: v.null(),
  handler: async (ctx, { id, ...values }) => {
    const owner = await user(ctx),
      row = await ctx.db.get("lumaAccounts", id);
    if (!row || row.owner !== owner || !row.active)
      fail("Calendar access required.");
    await ctx.db.patch("lumaAccounts", id, {
      ...values,
      webhookPending: undefined,
    });
    return null;
  },
});
export const reserveWebhook = internalMutation({
  args: { id: v.id("lumaAccounts") },
  returns: v.boolean(),
  handler: async (ctx, { id }) => {
    const owner = await user(ctx),
      row = await ctx.db.get("lumaAccounts", id);
    if (!row?.active || row.owner !== owner) fail("Calendar access required.");
    if (
      row.encryptedWebhook ||
      (row.webhookPending && Date.now() - row.webhookPending < 90000)
    )
      return false;
    await ctx.db.patch("lumaAccounts", id, { webhookPending: Date.now() });
    return true;
  },
});
export const disconnect = mutation({
  args: { id: v.id("lumaAccounts") },
  returns: v.null(),
  handler: async (ctx, { id }) => {
    const owner = await user(ctx),
      row = await ctx.db.get("lumaAccounts", id);
    if (!row || row.owner !== owner) fail("Calendar access required.");
    await ctx.db.patch("lumaAccounts", id, {
      active: false,
      encryptedKey: "",
      encryptedRefresh: undefined,
      expiresAt: undefined,
      refreshLease: undefined,
      refreshUntil: undefined,
      encryptedWebhook: undefined,
      webhookId: undefined,
    });
    return null;
  },
});
