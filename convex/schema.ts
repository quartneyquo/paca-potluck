import { defineSchema, defineTable } from "convex/server";
import { authTables } from "@convex-dev/auth/server";
import { v } from "convex/values";
import { eventFields, replyFields } from "./model";
export default defineSchema({
  ...authTables,
  hostLinks: defineTable({
    userId: v.id("users"),
    hash: v.string(),
    expires: v.number(),
  })
    .index("by_userId", ["userId"])
    .index("by_hash", ["hash"]),
  events: defineTable({
    ...eventFields,
    slug: v.string(),
    owner: v.string(),
    characterPortraitsEnabled: v.optional(v.boolean()),
    portraitsUsed: v.optional(v.number()),
    linkedCover: v.optional(v.string()),
    cover: v.optional(v.id("_storage")),
    count: v.number(),
    cards: v.number(),
    sharedCardsOpen: v.optional(v.boolean()),
    luma: v.optional(v.string()),
    lumaCanceled: v.optional(v.boolean()),
    generation: v.optional(v.object({ key: v.string(), started: v.number() })),
  })
    .index("by_slug", ["slug"])
    .index("by_owner", ["owner"]),
  lumaConnections: defineTable({
    accountId: v.optional(v.id("lumaAccounts")),
    eventId: v.id("events"),
    lumaId: v.string(),
    run: v.optional(v.string()),
    rerun: v.boolean(),
    lastSynced: v.optional(v.number()),
    webhookAt: v.optional(v.number()),
    error: v.optional(v.string()),
    nextPoll: v.optional(v.number()),
  })
    .index("by_eventId", ["eventId"])
    .index("by_lumaId", ["lumaId"])
    .index("by_nextPoll", ["nextPoll"]),
  lumaAccounts: defineTable({
    kind: v.optional(v.literal("oauth")),
    encryptedRefresh: v.optional(v.string()),
    expiresAt: v.optional(v.number()),
    refreshLease: v.optional(v.string()),
    refreshUntil: v.optional(v.number()),
    owner: v.string(),
    label: v.string(),
    fingerprint: v.string(),
    encryptedKey: v.string(),
    encryptedWebhook: v.optional(v.string()),
    webhookId: v.optional(v.string()),
    active: v.boolean(),
    webhookPending: v.optional(v.number()),
  })
    .index("by_owner", ["owner"])
    .index("by_owner_and_fingerprint", ["owner", "fingerprint"]),
  lumaOAuthFlows: defineTable({
    owner: v.string(),
    stateHash: v.string(),
    bindingHash: v.string(),
    verifier: v.string(),
    expires: v.number(),
  })
    .index("by_stateHash", ["stateHash"])
    .index("by_owner", ["owner"]),
  lumaGuests: defineTable({
    eventId: v.id("events"),
    lumaGuestId: v.string(),
    emailHash: v.string(),
    name: v.string(),
    status: v.string(),
    tickets: v.number(),
    seenRun: v.string(),
    profilePhoto: v.optional(v.string()),
    photoRequestedAt: v.optional(v.number()),
    photoDismissed: v.optional(v.boolean()),
    claimHash: v.optional(v.string()),
  })
    .index("by_eventId", ["eventId"])
    .index("by_eventId_and_lumaGuestId", ["eventId", "lumaGuestId"])
    .index("by_eventId_and_emailHash", ["eventId", "emailHash"])
    .index("by_eventId_and_claimHash", ["eventId", "claimHash"]),
  lumaCodes: defineTable({
    eventId: v.id("events"),
    emailHash: v.string(),
    codeHash: v.string(),
    requestHash: v.string(),
    expires: v.number(),
    attempts: v.number(),
  }).index("by_eventId_and_emailHash", ["eventId", "emailHash"]),
  menuArt: defineTable({
    eventId: v.id("events"),
    image: v.optional(v.id("_storage")),
    imageKey: v.optional(v.string()),
    automatic: v.optional(v.object({
      limit: v.number(), used: v.number(), due: v.optional(v.number()),
      failedKey: v.optional(v.string()), notice: v.optional(v.string()),
    })),
    job: v.optional(
      v.object({
        key: v.string(),
        attempt: v.string(),
        started: v.number(),
        automatic: v.optional(v.boolean()),
        requestId: v.optional(v.string()),
        processing: v.optional(v.boolean()),
      }),
    ),
  }).index("by_eventId", ["eventId"]),
  partifulSeats: defineTable({
    eventId: v.id("events"),
    rosterKey: v.string(),
    name: v.string(),
    token: v.optional(v.string()),
    saved: v.boolean(),
  })
    .index("by_eventId", ["eventId"])
    .index("by_eventId_and_token", ["eventId", "token"]),
  characterPortraits: defineTable({
    eventId: v.id("events"), replyId: v.id("replies"),
    slot: v.union(v.literal("person"), v.literal("companion")),
    description: v.string(), started: v.number(), requestId: v.optional(v.string()),
    state: v.union(v.literal("submitting"),v.literal("queued"),v.literal("processing"),v.literal("ready"),v.literal("failed"),v.literal("unfunded")),
    image: v.optional(v.id("_storage")),
  }),
  guestPhotos: defineTable({
    eventId: v.id("events"),
    replyId: v.id("replies"),
    jpeg: v.optional(v.string()),
    lumaUrl: v.optional(v.string()),
  }),
  replies: defineTable({
    ...replyFields,
    eventId: v.id("events"),
    editKey: v.optional(v.string()),
    guestAccount: v.optional(v.string()),
  })
    .index("by_eventId", ["eventId"])
    .index("by_eventId_and_guestAccount", ["eventId", "guestAccount"])
    .index("by_eventId_and_editKey", ["eventId", "editKey"]),
});
