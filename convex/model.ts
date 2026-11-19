import { getAuthUserId } from "@convex-dev/auth/server";
import { ConvexError, v } from "convex/values";
import type { QueryCtx, MutationCtx } from "./_generated/server";

export const avatar = v.union(
  v.literal("Maple"),
  v.literal("Biscuit"),
  v.literal("Sage"),
  v.literal("Poppy"),
  v.literal("Juniper"),
  v.literal("Honey"),
);
export const person = v.object({
  name: v.string(),
  avatar,
  character: v.optional(v.string()),
  characterId: v.optional(v.id("characterPortraits")),
  color: v.string(),
  photoId: v.optional(v.id("guestPhotos")),
});
export const theme = v.union(v.literal("harvest"), v.literal("winter"));
export const category = v.union(
  v.literal("Main"),
  v.literal("Side"),
  v.literal("Dessert"),
  v.literal("Drink"),
  v.literal("Other"),
);
export const eventFields = {
  title: v.string(),
  hostName: v.string(),
  when: v.string(),
  address: v.string(),
  description: v.string(),
  partiful: v.string(),
  plus: v.boolean(),
  theme,
};
const photoChange = v.optional(v.union(v.string(), v.null()));
export const photoChanges = {
  guestPhoto: photoChange,
  companionPhoto: photoChange,
};
export const replyFields = {
  person,
  companion: v.union(person, v.null()),
  going: v.boolean(),
  dish: v.string(),
  category,
};
export function fail(message: string): never {
  throw new ConvexError(message);
}
export function clean(
  value: string,
  max: number,
  label: string,
  required = false,
) {
  const text = value.trim();
  if (text.length > max || (required && !text)) fail("Check " + label + ".");
  return text;
}
type Ctx = QueryCtx | MutationCtx;
export async function hostId(ctx: Pick<QueryCtx, "auth">) {
  const identity = await ctx.auth.getUserIdentity();
  if (!identity || identity.issuer !== process.env.CONVEX_SITE_URL) return null;
  return getAuthUserId(ctx);
}

export async function guestIdentity(ctx: Pick<QueryCtx, "auth">) {
  const identity = await ctx.auth.getUserIdentity();
  if (!identity || identity.issuer !== process.env.CLERK_JWT_ISSUER_DOMAIN)
    fail("Sign in as a guest to save your RSVP.");
  return identity;
}

export async function user(ctx: Ctx) {
  const identity = await hostId(ctx);
  if (!identity) fail("Sign in to manage this event.");
  return identity;
}
export async function bySlug(ctx: Ctx, slug: string) {
  return ctx.db
    .query("events")
    .withIndex("by_slug", (q) => q.eq("slug", slug))
    .unique();
}
export async function owned(ctx: Ctx, slug: string) {
  const owner = await user(ctx),
    event = await bySlug(ctx, slug);
  if (!event || event.owner !== owner)
    fail("Only the host can edit this event.");
  return event;
}
