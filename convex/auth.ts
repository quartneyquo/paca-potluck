import { Passkey } from "@convex-dev/auth/providers/Passkey";
import { convexAuth } from "@convex-dev/auth/server";
import { ConvexCredentials } from "@convex-dev/auth/providers/ConvexCredentials";
import { brandedProvider, potluckOrigin, legacyHostOrigin } from "../lib/publicHost";
import { internal } from "./_generated/api";
import type { Id } from "./_generated/dataModel";

export const { auth, signIn, signOut, store, isAuthenticated } = convexAuth({
  providers: [
    Passkey,
    Passkey({
      id: brandedProvider,
      rp: { id: new URL(potluckOrigin).hostname, origin: potluckOrigin, name: "Paca Potluck" },
    }),
    ...(process.env.PUBLIC_SITE_URL
      ? [
          Passkey({
            id: "public-passkey",
            rp: {
              origin: process.env.PUBLIC_SITE_URL === legacyHostOrigin
                ? [legacyHostOrigin, potluckOrigin]
                : process.env.PUBLIC_SITE_URL,
              id: new URL(process.env.PUBLIC_SITE_URL).hostname,
              name: "Paca Potluck",
            },
          }),
        ]
      : []),
    ConvexCredentials({
      id: "host-link",
      authorize: async (params, ctx) => {
        if (typeof params.key !== "string") return null;
        const userId: Id<"users"> | null = await ctx.runMutation(
          internal.hostAccess.consumeLink,
          { key: params.key },
        );
        return userId ? { userId } : null;
      },
    }),
  ],
});
