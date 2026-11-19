import { queueMenuUpdate } from "./menuUpdates";
import type { Doc } from "./_generated/dataModel";
import type { QueryCtx, MutationCtx } from "./_generated/server";
import { hostId } from "./model";
import { hashKey, findGuestReply } from "./replyModel";

export async function lumaEnabled(
  ctx: Pick<QueryCtx, "db">,
  event: Doc<"events">,
) {
  const c = await ctx.db
    .query("lumaConnections")
    .withIndex("by_eventId", (q) => q.eq("eventId", event._id))
    .unique();
  if (!c?.accountId) return true;
  const account = await ctx.db.get("lumaAccounts", c.accountId);
  return !!account?.active && account.owner === event.owner;
}
export async function lumaGuest(
  ctx: Pick<QueryCtx, "db">,
  event: Doc<"events">,
  key?: string,
) {
  if (!event.luma || event.lumaCanceled || !key || !/^[a-f0-9]{64}$/.test(key))
    return null;
  if (!(await lumaEnabled(ctx, event))) return null;
  const hash = await hashKey(key);
  const guest = await ctx.db
    .query("lumaGuests")
    .withIndex("by_eventId_and_claimHash", (q) =>
      q.eq("eventId", event._id).eq("claimHash", hash),
    )
    .unique();
  return guest?.status === "approved" ? guest : null;
}
export async function canReadLuma(
  ctx: QueryCtx,
  event: Doc<"events">,
  key?: string,
) {
  return (
    !event.luma ||
    (await hostId(ctx)) === event.owner ||
    !!(await lumaGuest(ctx, event, key))
  );
}
export async function applyAttendance(
  ctx: MutationCtx,
  guest: Doc<"lumaGuests">,
  status: string,
  tickets: number,
) {
  const reply = await findGuestReply(
    ctx,
    guest.eventId,
    "luma|" + guest.lumaGuestId,
  );
  if (!reply) return;
  const going = status === "approved";
  const companion = tickets >= 2 ? reply.companion : null;
  const event = await ctx.db.get("events", guest.eventId);
  if (!event) return;
  const before = reply.going ? 1 + Number(!!reply.companion) : 0;
  const after = going ? 1 + Number(!!companion) : 0;
  if (!companion && reply.companion?.photoId)
    await ctx.db.delete("guestPhotos", reply.companion.photoId);
  await ctx.db.patch("replies", reply._id, { going, companion });
  if (reply.dish && going !== reply.going) await queueMenuUpdate(ctx, event);
  await ctx.db.patch("events", event._id, {
    count: event.count + after - before,
  });
}
