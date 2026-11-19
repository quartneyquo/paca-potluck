/// <reference types="vite/client" />
import { afterEach, beforeEach, expect, it, vi } from "vitest";
import { convexTest } from "convex-test";
import rateLimiter from "@convex-dev/rate-limiter/test";
import schema from "./schema";
import { api, internal } from "./_generated/api";
import { seal, unseal } from "./lumaSecrets";
const modules = import.meta.glob("./**/*.ts");
beforeEach(() => {
  vi.stubEnv("CONVEX_SITE_URL", "https://test.convex.site");
  vi.stubEnv("LUMA_ENCRYPTION_KEY", "a".repeat(64));
});
afterEach(() => {
  vi.unstubAllEnvs();
  vi.unstubAllGlobals();
});
it("encrypts credentials and binds decryption to their host", async () => {
  const cipher = await seal("private-api-key", "host-a");
  expect(cipher).not.toContain("private-api-key");
  expect(await unseal(cipher, "host-a")).toBe("private-api-key");
  await expect(unseal(cipher, "host-b")).rejects.toThrow();
});
it("lets independent hosts connect calendars, with isolated credentials, events, and disconnection", async () => {
  const t = convexTest(schema, modules);
  rateLimiter.register(t);
  const a = await t.run((ctx) => ctx.db.insert("users", { name: "Alice" }));
  const b = await t.run((ctx) => ctx.db.insert("users", { name: "Bob" }));
  const alice = t.withIdentity({
    subject: a,
    issuer: "https://test.convex.site",
  });
  const bob = t.withIdentity({
    subject: b,
    issuer: "https://test.convex.site",
  });
  const fetcher = vi.fn(async (url: string, init?: RequestInit) => {
    const key = (init?.headers as Record<string, string>)["x-luma-api-key"];
    const who = key === "alice-calendar-key" ? "Alice" : "Bob";
    if (url.includes("/webhooks/create"))
      return new Response(
        JSON.stringify({ id: "wh-" + who, secret: "whsec_" + who }),
      );
    if (url.includes("/users/get-self"))
      return new Response(JSON.stringify({ id: who }));
    if (url.includes("/entities/lookup"))
      return new Response(
        JSON.stringify({
          entity: { type: "event", event: { id: "evt-" + who } },
        }),
      );
    return new Response(
      JSON.stringify({
        id: "evt-" + who,
        access: "manage",
        name: who + " potluck",
        url: "https://luma.com/" + who,
        start_at: "2026-12-12T23:00:00Z",
        hosts: [{ name: who }],
      }),
    );
  });
  vi.stubGlobal("fetch", fetcher);
  await expect(
    t.action(api.luma.addCalendar, {
      apiKey: "alice-calendar-key",
      label: "Alice",
    }),
  ).rejects.toThrow(/Sign in/);
  const accountA = await alice.action(api.luma.addCalendar, {
    apiKey: "alice-calendar-key",
    label: "Alice calendar",
  });
  const accountB = await bob.action(api.luma.addCalendar, {
    apiKey: "bob-calendar-key",
    label: "Bob calendar",
  });
  expect(await alice.query(api.lumaAccounts.mine, {})).toEqual([
    { id: accountA, label: "Alice calendar", active: true, webhook: true },
  ]);
  expect((await bob.query(api.lumaAccounts.mine, {}))[0].id).toBe(accountB);
  const stored = await t.run((ctx) => ctx.db.get("lumaAccounts", accountA));
  expect(JSON.stringify(stored)).not.toContain("alice-calendar-key");
  expect(JSON.stringify(stored)).not.toContain("whsec_Alice");
  await expect(
    bob.action(api.luma.preview, {
      accountId: accountA,
      link: "https://luma.com/Alice",
    }),
  ).rejects.toThrow(/own Luma/);
  const previewA = await alice.action(api.luma.preview, {
    accountId: accountA,
    link: "https://luma.com/Alice",
  });
  const previewB = await bob.action(api.luma.preview, {
    accountId: accountB,
    link: "https://luma.com/Bob",
  });
  expect(previewA.hostName).toBe("Alice");
  expect(previewB.hostName).toBe("Bob");
  await alice.mutation(internal.lumaData.connect, {
    slug: "a".repeat(32),
    accountId: accountA,
    details: previewA,
  });
  await bob.mutation(internal.lumaData.connect, {
    slug: "b".repeat(32),
    accountId: accountB,
    details: previewB,
  });
  expect(
    (await alice.query(api.potlucks.mine, {})).map((e) => e.title),
  ).toEqual(["Alice potluck"]);
  expect((await bob.query(api.potlucks.mine, {})).map((e) => e.title)).toEqual([
    "Bob potluck",
  ]);
  await expect(
    bob.mutation(api.lumaAccounts.disconnect, { id: accountA }),
  ).rejects.toThrow(/access required/);
  await t.mutation(internal.lumaData.queue, {
    lumaId: "evt-Bob",
    accountId: accountA,
    canceled: true,
  });
  expect(
    (await bob.query(api.potlucks.invite, { slug: "b".repeat(32) }))
      ?.lumaCanceled,
  ).not.toBe(true);
  await alice.mutation(api.lumaAccounts.disconnect, { id: accountA });
  await expect(
    alice.action(api.luma.preview, {
      accountId: accountA,
      link: "https://luma.com/Alice",
    }),
  ).rejects.toThrow(/own Luma/);
  expect((await bob.query(api.lumaAccounts.mine, {}))[0].active).toBe(true);
});
it("allows new hosts to create independent standalone potlucks", async () => {
  const t = convexTest(schema, modules);
  const a = await t.run((ctx) => ctx.db.insert("users", { name: "A" }));
  const b = await t.run((ctx) => ctx.db.insert("users", { name: "B" }));
  const host = (subject: string) =>
    t.withIdentity({ subject, issuer: "https://test.convex.site" });
  const event = {
    create: true,
    title: "My potluck",
    hostName: "Host",
    when: "2026-12-12T15:00",
    address: "My venue",
    description: "",
    plus: true,
    theme: "harvest" as const,
    partiful: "",
  };
  await host(a).mutation(api.potlucks.saveEvent, {
    ...event,
    slug: "c".repeat(32),
  });
  await host(b).mutation(api.potlucks.saveEvent, {
    ...event,
    slug: "d".repeat(32),
  });
  expect(await host(a).query(api.potlucks.mine, {})).toHaveLength(1);
  await expect(
    host(b).mutation(api.potlucks.saveEvent, {
      ...event,
      create: false,
      slug: "c".repeat(32),
    }),
  ).rejects.toThrow(/Only the host/);
});
