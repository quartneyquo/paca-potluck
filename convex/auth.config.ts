import type { AuthConfig } from "convex/server";

const clerkIssuer = process.env.CLERK_JWT_ISSUER_DOMAIN;
export default {
  providers: [
    { domain: process.env.CONVEX_SITE_URL!, applicationID: "convex" },
    ...(clerkIssuer ? [{ domain: clerkIssuer, applicationID: "convex" }] : []),
  ],
} satisfies AuthConfig;
