import { action } from "./_generated/server";
import { internal } from "./_generated/api";
import { v } from "convex/values";
import { fail, guestIdentity, photoChanges, replyFields } from "./model";

type ClerkContact = { verification?: { status?: string } | null };

export const respond = action({
  args: {
    slug: v.string(),
    key: v.optional(v.string()),
    ...replyFields,
    ...photoChanges,
  },
  handler: async (ctx, args): Promise<void> => {
    const identity = await guestIdentity(ctx);
    const secret = process.env.CLERK_SECRET_KEY;
    if (!secret) fail("Guest verification is unavailable. Try again later.");
    const response = await fetch(
      "https://api.clerk.com/v1/users/" + encodeURIComponent(identity.subject),
      { headers: { Authorization: "Bearer " + secret } },
    );
    if (!response.ok)
      fail("We couldn’t verify your account. Please try again.");
    const user: {
      id: string;
      email_addresses: ClerkContact[];
      phone_numbers: ClerkContact[];
    } = await response.json();
    if (
      user.id !== identity.subject ||
      ![...user.email_addresses, ...user.phone_numbers].some(
        (contact) => contact.verification?.status === "verified",
      )
    )
      fail(
        "Verify an email address or phone number in your guest account, then save again.",
      );
    await ctx.runMutation(internal.potlucks.saveVerifiedReply, args);
  },
});
