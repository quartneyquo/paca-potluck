/// <reference types="vite/client" />
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { convexTest } from "convex-test";
import rateLimiter from "@convex-dev/rate-limiter/test";
import schema from "./schema";
import { api, internal } from "./_generated/api";
import {
  digest,
  eventDetails,
  lumaLink,
  verifyLumaSignature,
} from "../lib/luma";
import { hashKey } from "./replyModel";
const modules = import.meta.glob("./**/*.ts");
const slug = "a".repeat(32),
  key = "b".repeat(64),
  requestKey = "c".repeat(64);
const details = {
  lumaId: "evt-test",
  luma: "https://luma.com/test",
  title: "Private potluck",
  when: "2026-12-12T15:00",
  address: "Private location",
  description: "Private invitation",
  linkedCover: "https://images.lumacdn.com/example.png",
  plus: true,
  hostName: "AI Valley",
};
const card = {
  slug,
  key,
  person: { name: "Spoofed name", avatar: "Maple" as const, color: "#fff4e0" },
  companion: null,
  going: true,
  dish: "Pumpkin pie",
  category: "Dessert" as const,
};
async function fixture() {
  const t = convexTest(schema, modules);
  rateLimiter.register(t);
  const user = await t.run((ctx) => ctx.db.insert("users", { name: "Host" }));
  const host = t.withIdentity({
    subject: user,
    issuer: "https://test.convex.site",
  });
  await host.mutation(internal.lumaData.connect, { slug, details });
  const c = await t.run(
    async (ctx) => (await ctx.db.query("lumaConnections").first())!,
  );
  await t.run((ctx) =>
    ctx.db.patch("lumaConnections", c._id, { run: "run-1" }),
  );
  const guest = {
    lumaGuestId: "g-test",
    emailHash: await digest("guest@example.com"),
    name: "Real Guest",
    status: "approved",
    tickets: 2,
  };
  await t.mutation(internal.lumaData.upsertPage, {
    id: c._id,
    run: "run-1",
    guests: [guest],
  });
  return { t, host, c, guest, user };
}
async function claim(
  t: Awaited<ReturnType<typeof fixture>>["t"],
  code = "123456",
) {
  const emailHash = await digest("guest@example.com"),
    requestHash = await hashKey(requestKey);
  expect(
    await t.mutation(internal.lumaData.issueCode, {
      slug,
      emailHash,
      requestHash,
      codeHash: await digest(`${slug}|${emailHash}|${requestHash}|${code}`),
    }),
  ).toBe(true);
  return { slug, email: "guest@example.com", requestKey, key, code };
}
beforeEach(() => {
  vi.stubEnv("CONVEX_SITE_URL", "https://test.convex.site");
});
afterEach(() => {
  vi.unstubAllEnvs();
  vi.unstubAllGlobals();
  vi.useRealTimers();
});

describe("Luma guest access", () => {
  it("shows unclaimed Luma guests to their host and fills in a saved card", async () => {
    const { t, host } = await fixture();
    const args = { slug, paginationOpts: { cursor: null, numItems: 25 } };
    await expect(t.query(api.lumaData.hostRoster, args)).rejects.toThrow();
    const other = await t.run(ctx => ctx.db.insert("users", { name: "Other host" }));
    await expect(t.withIdentity({subject: other, issuer: "https://test.convex.site"}).query(api.lumaData.hostRoster, args)).rejects.toThrow(/host/);
    const { page } = await host.query(api.lumaData.hostRoster, args);
    expect(page).toEqual([{id: expect.any(String), name: "Real Guest", status: "approved", alpaca: null, dish: null}]);
    const verification = await claim(t);
    await t.mutation(api.lumaData.verifyCode, verification);
    await t.mutation(api.lumaData.saveCard, card);
    const saved = await host.query(api.lumaData.hostRoster, args);
    expect(saved.page).toEqual([{...page[0], alpaca: "Maple", dish: "Pumpkin pie"}]);
  });
  it("prefills the verified guest photo, keeps the alpaca, and remembers removal across syncs", async () => {
    const { t, host, guest } = await fixture();
    const row = await t.run(ctx => ctx.db.query("lumaGuests").first());
    const photo = "https://images.lumacdn.com/avatars/guest.jpg";
    await t.run(ctx => ctx.db.patch("lumaGuests",row!._id,{photoRequestedAt:1}));
    const update = {guestId:row!._id,emailHash:guest.emailHash,requestedAt:1,photo};
    await t.mutation(internal.lumaData.storeProfilePhoto, update);
    expect(await t.query(api.lumaData.myCard,{slug,key})).toBeNull();
    await t.mutation(api.lumaData.verifyCode,await claim(t));
    expect((await t.query(api.lumaData.myCard,{slug,key}))?.profilePhoto).toBe(photo);
    await t.mutation(api.lumaData.saveCard,{...card,useLumaPhoto:true});
    const saved = (await t.query(api.lumaData.myCard,{slug,key}))!.reply!;
    expect(saved.person.avatar).toBe("Maple");
    expect(await host.query(api.guestPhotos.portrait,{slug,id:saved.person.photoId!})).toBe(photo);
    const upload = "data:image/jpeg;base64," + btoa(String.fromCharCode(255,216,255,224,0,4,0,0,255,217));
    await t.mutation(api.lumaData.saveCard,{...card,guestPhoto:upload});
    await t.mutation(api.lumaData.saveCard,{...card,useLumaPhoto:true});
    expect(await host.query(api.guestPhotos.portrait,{slug,id:saved.person.photoId!})).toBe(upload);
    await t.mutation(api.lumaData.saveCard,{...card,guestPhoto:null});
    await t.mutation(internal.lumaData.storeProfilePhoto,update);
    const removed = await t.query(api.lumaData.myCard,{slug,key});
    expect(removed?.profilePhoto).toBeUndefined();
    expect(removed?.reply?.person.photoId).toBeUndefined();
  });
  it("hides private details, roster, and menu until email ownership is verified", async () => {
    const { t, host, c } = await fixture();
    await t.run(ctx => ctx.db.patch(c.eventId, { portraitsUsed: 3 }));
    const publicInvite = await t.query(api.potlucks.invite, { slug });
    expect(publicInvite).not.toHaveProperty("portraitsUsed");
    expect(publicInvite).not.toHaveProperty("owner");
    expect(publicInvite?.address).toBe("");
    expect((await t.query(api.potlucks.invite, { slug }))?.description).toBe(
      "",
    );
    expect((await host.query(api.potlucks.invite, { slug }))?.address).toBe(
      "Private location",
    );
    await expect(t.mutation(api.lumaData.saveCard, card)).rejects.toThrow(
      /Verify/,
    );
    const args = await claim(t);
    expect(
      await t.mutation(api.lumaData.verifyCode, { ...args, code: "000000" }),
    ).toBe(false);
    expect(await t.mutation(api.lumaData.verifyCode, args)).toBe(true);
    expect(await t.mutation(api.lumaData.verifyCode, args)).toBe(false);
    await t.mutation(api.lumaData.saveCard, card);
    expect(
      (await t.query(api.lumaData.myCard, { slug, key }))?.reply?.person.name,
    ).toBe("Real Guest");
    expect(
      (await t.query(api.potlucks.invite, { slug, lumaKey: key }))?.address,
    ).toBe("Private location");
    expect(await t.query(api.potlucks.table, { slug })).toEqual([]);
    const table = await t.query(api.potlucks.table, { slug, lumaKey: key });
    expect(table).toHaveLength(1);
    expect(JSON.stringify(table)).not.toMatch(
      /emailHash|claimHash|example.com/,
    );
    await expect(t.query(api.lumaData.status, { slug })).rejects.toThrow(
      /Sign in/,
    );
  });
  it("expires codes, locks out after five failures, and binds codes to the requesting browser", async () => {
    const { t } = await fixture();
    const args = await claim(t);
    expect(
      await t.mutation(api.lumaData.verifyCode, {
        ...args,
        requestKey: "d".repeat(64),
      }),
    ).toBe(false);
    for (let i = 0; i < 5; i++)
      expect(
        await t.mutation(api.lumaData.verifyCode, { ...args, code: "000000" }),
      ).toBe(false);
    expect(await t.mutation(api.lumaData.verifyCode, args)).toBe(false);
    const next = await claim(t, "654321");
    await t.run(async (ctx) => {
      const code = (await ctx.db.query("lumaCodes").first())!;
      await ctx.db.patch("lumaCodes", code._id, { expires: 0 });
    });
    expect(await t.mutation(api.lumaData.verifyCode, next)).toBe(false);
  });
  it("does not claim unknown or unapproved emails, and throttles repeated emails", async () => {
    const { t, c, guest } = await fixture();
    const a = {
      slug,
      emailHash: await digest("missing@example.com"),
      requestHash: await hashKey(requestKey),
      codeHash: "unused",
    };
    expect(await t.mutation(internal.lumaData.issueCode, a)).toBe(false);
    await claim(t);
    await claim(t);
    expect(
      await t.mutation(internal.lumaData.issueCode, {
        ...a,
        emailHash: guest.emailHash,
      }),
    ).toBe(false);
    await t.mutation(internal.lumaData.upsertPage, {
      id: c._id,
      run: "run-1",
      guests: [{ ...guest, status: "waitlist" }],
    });
    expect(
      await t.mutation(api.lumaData.verifyCode, {
        slug,
        email: "guest@example.com",
        code: "123456",
        requestKey,
        key,
      }),
    ).toBe(false);
  });
  it("preserves alpacas and dishes across RSVP updates without duplicating cards, and revokes declined guests", async () => {
    const { t, c, guest } = await fixture();
    await t.mutation(api.lumaData.verifyCode, await claim(t));
    const companion = {
      name: "Friend",
      avatar: "Sage" as const,
      color: "#d4e4c7",
    };
    await t.mutation(api.lumaData.saveCard, { ...card, companion });
    await t.mutation(api.lumaData.saveCard, { ...card, companion });
    expect(
      (await t.query(api.potlucks.invite, { slug, lumaKey: key }))?.count,
    ).toBe(2);
    await t.mutation(internal.lumaData.upsertPage, {
      id: c._id,
      run: "run-1",
      guests: [{ ...guest, tickets: 1 }],
    });
    expect(
      (await t.query(api.potlucks.invite, { slug, lumaKey: key }))?.count,
    ).toBe(1);
    await expect(
      t.mutation(api.lumaData.saveCard, { ...card, companion }),
    ).rejects.toThrow(/extra ticket/);
    await t.mutation(internal.lumaData.upsertPage, {
      id: c._id,
      run: "run-1",
      guests: [{ ...guest, status: "declined" }],
    });
    expect(await t.query(api.lumaData.myCard, { slug, key })).toBe(null);
    await expect(t.mutation(api.lumaData.saveCard, card)).rejects.toThrow(
      /Verify/,
    );
    await t.mutation(internal.lumaData.upsertPage, {
      id: c._id,
      run: "run-1",
      guests: [guest],
    });
    expect(
      (await t.query(api.lumaData.myCard, { slug, key }))?.reply?.dish,
    ).toBe("Pumpkin pie");
    expect(
      (await t.query(api.potlucks.invite, { slug, lumaKey: key }))?.cards,
    ).toBe(1);
  });
  it("rejects stale sync pages, revokes removed guests only after a full sync, and invalidates changed emails", async () => {
    const { t, c, guest } = await fixture();
    await t.mutation(api.lumaData.verifyCode, await claim(t));
    expect(
      await t.mutation(internal.lumaData.upsertPage, {
        id: c._id,
        run: "old-run",
        guests: [{ ...guest, status: "declined" }],
      }),
    ).toBe(false);
    expect(await t.query(api.lumaData.myCard, { slug, key })).not.toBeNull();
    await t.mutation(internal.lumaData.upsertPage, {
      id: c._id,
      run: "run-1",
      guests: [{ ...guest, emailHash: await digest("changed@example.com") }],
    });
    expect(await t.query(api.lumaData.myCard, { slug, key })).toBeNull();
    await t.run((ctx) =>
      ctx.db.patch("lumaConnections", c._id, { run: "run-2" }),
    );
    await t.mutation(internal.lumaData.finish, {
      id: c._id,
      run: "run-2",
      cursor: null,
    });
    expect(
      (await t.run((ctx) => ctx.db.query("lumaGuests").first()))?.status,
    ).toBe("removed");
  });
});
describe("Luma ingestion", () => {
  it("rejects lookalike links and keeps Pacific dates correct", () => {
    expect(lumaLink("https://luma.com.attacker.test/hello")).toBe("");
    expect(lumaLink("https://user@luma.com/hello")).toBe("");
    expect(lumaLink("https://lu.ma/hello?utm_source=test")).toBe(
      "https://luma.com/hello",
    );
    expect(
      eventDetails({
        ...details,
        id: "evt-test",
        access: "manage",
        name: "Party",
        start_at: "2026-12-12T23:00:00Z",
        url: "https://luma.com/test",
      }).when,
    ).toBe("2026-12-12T15:00");
  });
  it("verifies signatures and rejects stale or tampered webhook bodies", async () => {
    const body = JSON.stringify({
      type: "guest.updated",
      data: { event: { id: "evt-test" } },
    });
    const secret = "whsec_test",
      time = Math.floor(Date.now() / 1000);
    const key = await crypto.subtle.importKey(
      "raw",
      new TextEncoder().encode(secret),
      { name: "HMAC", hash: "SHA-256" },
      false,
      ["sign"],
    );
    const bytes = await crypto.subtle.sign(
      "HMAC",
      key,
      new TextEncoder().encode(`${time}.${body}`),
    );
    const sig = Array.from(new Uint8Array(bytes), (x) =>
      x.toString(16).padStart(2, "0"),
    ).join("");
    const header = `t=${time},v1=${sig}`;
    expect(await verifyLumaSignature(secret, header, body, time * 1000)).toBe(
      true,
    );
    expect(
      await verifyLumaSignature(secret, header, body + " ", time * 1000),
    ).toBe(false);
    expect(
      await verifyLumaSignature(secret, header, body, (time + 301) * 1000),
    ).toBe(false);
  });
  it("scopes calendar access to the configured host and imports every guest page", async () => {
    vi.useFakeTimers();
    const { t, host, c, user } = await fixture();
    await t.run((ctx) =>
      ctx.db.patch("lumaConnections", c._id, { run: "run-2" }),
    );
    vi.stubEnv("LUMA_API_KEY", "test-secret");
    vi.stubEnv("LUMA_HOST_USER_ID", user);
    const event = {
      id: "evt-test",
      access: "manage",
      name: "Updated title",
      start_at: "2026-12-12T23:00:00Z",
      url: details.luma,
    };
    const g = (id: string) => ({
      id,
      user_email: `${id}@example.com`,
      user_name: id,
      approval_status: "approved",
      event_tickets: [{}],
    });
    const fetcher = vi.fn(
      async (url: string) =>
        new Response(
          JSON.stringify(
            url.includes("/events/get?")
              ? event
              : url.includes("pagination_cursor=next")
                ? { entries: [g("g-2")], has_more: false }
                : { entries: [g("g-1")], has_more: true, next_cursor: "next" },
          ),
          { status: 200 },
        ),
    );
    vi.stubGlobal("fetch", fetcher);
    await expect(
      t.action(api.luma.preview, { link: details.luma }),
    ).rejects.toThrow(/Sign in/);
    await t.action(internal.luma.syncPage, {
      id: c._id,
      run: "run-2",
      attempt: 0,
    });
    await t.finishAllScheduledFunctions(vi.runAllTimers);
    const guests = await t.run((ctx) => ctx.db.query("lumaGuests").take(10));
    expect(
      guests
        .filter((g) => g.status === "approved")
        .map((g) => g.lumaGuestId)
        .sort(),
    ).toEqual(["g-1", "g-2"]);
    expect(
      (await host.query(api.lumaData.status, { slug }))?.lastSynced,
    ).not.toBeNull();
    expect((await host.query(api.potlucks.invite, { slug }))?.title).toBe(
      "Updated title",
    );
    expect(fetcher).toHaveBeenCalledTimes(3);
  });
  it("accepts signed webhooks, coalesces duplicates, and immediately closes canceled events", async () => {
    const { t, c } = await fixture();
    await t.mutation(api.lumaData.verifyCode, await claim(t));
    vi.stubEnv("LUMA_WEBHOOK_SECRET", "whsec_test");
    expect(
      (await t.fetch("/luma/webhook", { method: "POST", body: "{}" })).status,
    ).toBe(401);
    async function webhook(type: string) {
      const body = JSON.stringify({
        type,
        data: type.startsWith("guest.")
          ? { event: { id: "evt-test" } }
          : { id: "evt-test" },
      });
      const ts = Math.floor(Date.now() / 1000),
        key = await crypto.subtle.importKey(
          "raw",
          new TextEncoder().encode("whsec_test"),
          { name: "HMAC", hash: "SHA-256" },
          false,
          ["sign"],
        );
      const bytes = await crypto.subtle.sign(
        "HMAC",
        key,
        new TextEncoder().encode(`${ts}.${body}`),
      );
      const sig = Array.from(new Uint8Array(bytes), (x) =>
        x.toString(16).padStart(2, "0"),
      ).join("");
      return t.fetch("/luma/webhook", {
        method: "POST",
        body,
        headers: { "Webhook-Signature": `t=${ts},v1=${sig}` },
      });
    }
    expect((await webhook("guest.updated")).status).toBe(200);
    expect((await webhook("guest.updated")).status).toBe(200);
    expect(
      (await t.run((ctx) => ctx.db.get("lumaConnections", c._id)))?.rerun,
    ).toBe(true);
    expect((await webhook("event.canceled")).status).toBe(200);
    expect(await t.query(api.lumaData.myCard, { slug, key })).toBeNull();
    expect(await t.query(api.potlucks.table, { slug, lumaKey: key })).toEqual(
      [],
    );
  });
  it("delivers a code only to an approved RSVP and creates no guest account", async () => {
    const { t } = await fixture();
    vi.stubEnv("RESEND_API_KEY", "test-key");
    vi.stubEnv("LUMA_EMAIL_FROM", "Potluck <test@example.com>");
    const fetcher = vi.fn(
      async () =>
        new Response(JSON.stringify({ id: "test-email" }), { status: 200 }),
    );
    vi.stubGlobal("fetch", fetcher);
    expect(
      await t.action(api.luma.requestCode, {
        slug,
        email: "missing@example.com",
        requestKey,
      }),
    ).toBeNull();
    expect(fetcher).not.toHaveBeenCalled();
    expect(
      await t.action(api.luma.requestCode, {
        slug,
        email: " Guest@Example.com ",
        requestKey,
      }),
    ).toBeNull();
    expect(fetcher).toHaveBeenCalledTimes(1);
    const sent = JSON.parse(
      (fetcher.mock.calls[0] as unknown as [string, RequestInit])[1]
        .body as string,
    );
    const code = sent.text.match(/\b\d{6}\b/)[0];
    expect(sent.to).toEqual(["guest@example.com"]);
    expect(
      await t.mutation(api.lumaData.verifyCode, {
        slug,
        email: "Guest@Example.com",
        requestKey,
        key,
        code,
      }),
    ).toBe(true);
    expect(
      await t.run(async (ctx) => (await ctx.db.query("users").take(10)).length),
    ).toBe(1);
  });
});
