import { v } from "convex/values";
import { listPasskeyCredentials } from "@convex-dev/auth/server";
import { brandedProvider } from "../lib/publicHost";
import { action, internalMutation, mutation, query } from "./_generated/server";
import { fail, user } from "./model";
import { hashKey } from "./replyModel";

export const createLink = mutation({
  args: { key: v.string() },
  returns: v.null(),
  handler: async (ctx, { key }) => {
    const userId = await user(ctx);
    const hash = await hashKey(key);
    const previous = await ctx.db
      .query("hostLinks")
      .withIndex("by_userId", (q) => q.eq("userId", userId))
      .unique();
    const collision = await ctx.db
      .query("hostLinks")
      .withIndex("by_hash", (q) => q.eq("hash", hash))
      .unique();
    if (collision && collision.userId !== userId) fail("Try connecting again.");
    const values = { userId, hash, expires: Date.now() + 5 * 60 * 1000 };
    if (previous) await ctx.db.replace("hostLinks", previous._id, values);
    else await ctx.db.insert("hostLinks", values);
    return null;
  },
});

export const consumeLink = internalMutation({
  args: { key: v.string() },
  returns: v.union(v.id("users"), v.null()),
  handler: async (ctx, { key }) => {
    if (!/^[a-f0-9]{64}$/.test(key)) return null;
    const hash = await hashKey(key);
    const link = await ctx.db
      .query("hostLinks")
      .withIndex("by_hash", (q) => q.eq("hash", hash))
      .unique();
    if (!link || link.expires < Date.now()) return null;
    await ctx.db.delete("hostLinks", link._id);
    return link.userId;
  },
});

// Use the same email lookup as the passkey provider. Only a signed assertion opens an account.
export const selectPublicProvider = action({
  args: { email: v.string() },
  returns: v.union(v.literal("public-passkey"), v.literal(brandedProvider)),
  handler: async (ctx, { email }) => {
    if (!email || email.length > 254) fail("Enter a valid host email.");
    const hasKey = async (provider: string) =>
      (await listPasskeyCredentials(ctx, { provider, email })).length > 0;
    if (await hasKey(brandedProvider)) return brandedProvider;
    return await hasKey("public-passkey") ? "public-passkey" : brandedProvider;
  },
});

export const hasOnlinePasskey = query({
  args: { branded: v.optional(v.boolean()) },
  returns: v.boolean(),
  handler: async (ctx, { branded }) => {
    const userId = await user(ctx);
    return !!(await ctx.db
      .query("authAccounts")
      .withIndex("userIdAndProvider", (q) =>
        q.eq("userId", userId).eq("provider", branded ? brandedProvider : "public-passkey"),
      )
      .first());
  },
});
