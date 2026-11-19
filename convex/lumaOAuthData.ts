import { v } from "convex/values";
import { internalMutation } from "./_generated/server";
import { user, fail } from "./model";
import { digest } from "../lib/luma";
export const start = internalMutation({
  args: {
    stateHash: v.string(),
    bindingHash: v.string(),
    verifier: v.string(),
  },
  returns: v.null(),
  handler: async (ctx, a) => {
    const owner = await user(ctx);
    const old = await ctx.db
      .query("lumaOAuthFlows")
      .withIndex("by_owner", (q) => q.eq("owner", owner))
      .take(20);
    for (const flow of old) await ctx.db.delete("lumaOAuthFlows", flow._id);
    await ctx.db.insert("lumaOAuthFlows", {
      ...a,
      owner,
      expires: Date.now() + 600000,
    });
    return null;
  },
});
export const consume = internalMutation({
  args: { state: v.string(), binding: v.string() },
  returns: v.union(
    v.null(),
    v.object({ owner: v.string(), verifier: v.string() }),
  ),
  handler: async (ctx, a) => {
    if (!/^[a-f0-9]{64}$/.test(a.state) || !/^[a-f0-9]{64}$/.test(a.binding))
      return null;
    const stateHash = await digest(a.state);
    const flow = await ctx.db
      .query("lumaOAuthFlows")
      .withIndex("by_stateHash", (q) => q.eq("stateHash", stateHash))
      .unique();
    if (
      !flow ||
      flow.expires < Date.now() ||
      flow.bindingHash !== (await digest(a.binding))
    )
      return null;
    await ctx.db.delete("lumaOAuthFlows", flow._id);
    return { owner: flow.owner, verifier: flow.verifier };
  },
});
export const store = internalMutation({
  args: {
    owner: v.string(),
    encryptedKey: v.string(),
    encryptedRefresh: v.optional(v.string()),
    expiresAt: v.number(),
    fingerprint: v.string(),
  },
  returns: v.id("lumaAccounts"),
  handler: async (ctx, a) => {
    const userId = ctx.db.normalizeId("users", a.owner);
    if (!userId || !(await ctx.db.get("users", userId)))
      fail("Host account unavailable.");
    const rows = await ctx.db
      .query("lumaAccounts")
      .withIndex("by_owner", (q) => q.eq("owner", a.owner))
      .take(50);
    if (rows.length >= 50) fail("Calendar connection limit reached.");
    return ctx.db.insert("lumaAccounts", {
      ...a,
      label: "Luma sign-in",
      kind: "oauth",
      active: true,
    });
  },
});
export const reserveRefresh = internalMutation({
  args: { id: v.id("lumaAccounts"), lease: v.string() },
  returns: v.boolean(),
  handler: async (ctx, { id, lease }) => {
    const a = await ctx.db.get("lumaAccounts", id);
    if (
      !a?.active ||
      a.kind !== "oauth" ||
      (a.refreshUntil && a.refreshUntil > Date.now())
    )
      return false;
    await ctx.db.patch("lumaAccounts", id, {
      refreshLease: lease,
      refreshUntil: Date.now() + 60000,
    });
    return true;
  },
});
export const saveRefresh = internalMutation({
  args: {
    id: v.id("lumaAccounts"),
    lease: v.string(),
    encryptedKey: v.string(),
    encryptedRefresh: v.optional(v.string()),
    expiresAt: v.number(),
  },
  returns: v.boolean(),
  handler: async (ctx, { id, lease, ...tokens }) => {
    const a = await ctx.db.get("lumaAccounts", id);
    if (!a?.active || a.refreshLease !== lease) return false;
    await ctx.db.patch("lumaAccounts", id, {
      ...tokens,
      encryptedRefresh: tokens.encryptedRefresh ?? a.encryptedRefresh,
      refreshLease: undefined,
      refreshUntil: undefined,
    });
    return true;
  },
});
