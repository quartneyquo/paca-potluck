import { saveCharacter } from "./characters";
import { queueMenuUpdate } from "./menuUpdates";
import type { ObjectType } from "convex/values";
import type { Doc, Id } from "./_generated/dataModel";
import type { MutationCtx, QueryCtx } from "./_generated/server";
import { clean, fail, photoChanges, replyFields } from "./model";

export async function hashKey(key: string) {
  if (!/^[a-f0-9]{64}$/.test(key)) fail("Please reopen this invitation.");
  const hash = await crypto.subtle.digest(
    "SHA-256",
    new TextEncoder().encode(key),
  );
  return Array.from(new Uint8Array(hash), (x) =>
    x.toString(16).padStart(2, "0"),
  ).join("");
}
export async function findGuestReply(
  ctx: Pick<QueryCtx, "db">,
  eventId: Id<"events">,
  guestAccount: string,
  legacyKey?: string,
) {
  const current = await ctx.db
    .query("replies")
    .withIndex("by_eventId_and_guestAccount", (q) =>
      q.eq("eventId", eventId).eq("guestAccount", guestAccount),
    )
    .unique();
  if (current || !legacyKey) return current;
  const hash = await hashKey(legacyKey);
  const legacy = await ctx.db
    .query("replies")
    .withIndex("by_eventId_and_editKey", (q) =>
      q.eq("eventId", eventId).eq("editKey", hash),
    )
    .unique();
  return legacy?.guestAccount ? null : legacy;
}

export async function saveGuestReply(
  ctx: MutationCtx,
  event: Doc<"events">,
  guestAccount: string,
  a: ObjectType<typeof replyFields> & ObjectType<typeof photoChanges>,
  legacyKey?: string,
  lumaPhoto?: string,
) {
  const last = await findGuestReply(ctx, event._id, guestAccount, legacyKey);
  if (!last && event.cards >= 250)
    fail("This table has reached its 250-response limit.");
  const going = event.partiful ? true : a.going;
  const person: Doc<"replies">["person"] = {
    character: clean(a.person.character ?? last?.person.character ?? "", 220, "the character description") || undefined,
    avatar: a.person.avatar,
    color: a.person.color,
    photoId: last?.person.photoId,
    name: clean(a.person.name, 60, "your name", true),
  };
  const companion: Doc<"replies">["companion"] =
    going && a.companion
      ? {
          character: clean(a.companion.character ?? last?.companion?.character ?? "", 220, "the character description") || undefined,
          avatar: a.companion.avatar,
          color: a.companion.color,
          photoId: last?.companion?.photoId,
          name:
            clean(a.companion.name, 60, "the plus-one name") ||
            person.name + "’s guest",
        }
      : null;
  if (companion && !event.plus) fail("This invitation is for one guest.");
  if (
    !/^#[0-9a-f]{6}$/i.test(person.color) ||
    (companion && !/^#[0-9a-f]{6}$/i.test(companion.color))
  )
    fail("Choose a valid background color.");
  const fields = {
    person,
    companion,
    going,
    dish: going ? clean(a.dish, 100, "the dish") : "",
    category: a.category,
  };
  const replyId =
    last?._id ??
    (await ctx.db.insert("replies", {
      eventId: event._id,
      guestAccount,
      ...fields,
    }));
  person.photoId = await savePhoto(
    ctx,
    event._id,
    replyId,
    person.photoId,
    going ? a.guestPhoto : null,
    lumaPhoto,
  );
  const companionPhotoId = await savePhoto(
    ctx,
    event._id,
    replyId,
    last?.companion?.photoId,
    companion ? a.companionPhoto : null,
  );
  if (companion) companion.photoId = companionPhotoId;
  person.characterId = await saveCharacter(ctx,event._id,replyId,"person",going ? person.character : undefined,last?.person.characterId);
  const companionCharacter = await saveCharacter(ctx,event._id,replyId,"companion",companion?.character,last?.companion?.characterId);
  if (companion) companion.characterId = companionCharacter;
  if (last || person.photoId || companionPhotoId || person.characterId || companionCharacter)
    await ctx.db.patch("replies", replyId, {
      ...fields,
      guestAccount,
      editKey: undefined,
    });
  if ((last?.going ? last.dish : "") !== fields.dish) await queueMenuUpdate(ctx, event);
  const old = last?.going ? 1 + Number(!!last.companion) : 0,
    now = going ? 1 + Number(!!companion) : 0;
  await ctx.db.patch("events", event._id, {
    count: event.count + now - old,
    cards: event.cards + (last ? 0 : 1),
  });
}

async function savePhoto(
  ctx: MutationCtx,
  eventId: Id<"events">,
  replyId: Id<"replies">,
  existing: Id<"guestPhotos"> | undefined,
  change: string | null | undefined,
  lumaPhoto?: string,
) {
  if (change === undefined) {
    if (!existing && lumaPhoto) return ctx.db.insert("guestPhotos", {eventId,replyId,lumaUrl:lumaPhoto});
    return existing;
  }
  if (change === null) {
    if (existing) await ctx.db.delete("guestPhotos", existing);
    return undefined;
  }
  // All guest upload entry points send a small, square, browser-encoded JPEG.
  if (
    change.length > 48000 ||
    !/^data:image\/jpeg;base64,\/9j\/[A-Za-z0-9+/]+=*$/.test(change)
  )
    fail("Choose a smaller JPEG portrait.");
  const data = atob(change.slice("data:image/jpeg;base64,".length));
  if (
    data.charCodeAt(data.length - 2) !== 255 ||
    data.charCodeAt(data.length - 1) !== 217
  )
    fail("The photo could not be read.");
  if (existing) {
    await ctx.db.patch("guestPhotos", existing, { jpeg: change, lumaUrl: undefined });
    return existing;
  }
  return await ctx.db.insert("guestPhotos", { eventId, replyId, jpeg: change });
}
