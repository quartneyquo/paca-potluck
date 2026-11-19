/// <reference types="vite/client" />
import { expect, it, vi } from "vitest";
import { convexTest } from "convex-test";
import schema from "./schema";
import { api, internal } from "./_generated/api";
import { illustrationPlan, menuSnapshot } from "../lib/menu";

const winter = {
  title: "AI Valley & Friends Holiday Gathering",
  theme: "winter",
} as const;
const dishes = [
  "Sweet potato pie",
  "Brown butter cornbread",
  "Roasted Brussels sprouts",
  "Spiced apple cider",
];
const rows = dishes.map((dish) => ({ going: true, dish }));

it("paints all four foods in the event's setting and leaves guest details out", () => {
  const snapshot = menuSnapshot(winter, [
    ...rows,
    { ...rows[0] },
    { going: false, dish: "Declined guest's entrée" },
  ]);
  expect(snapshot.legacyKey).toBe(JSON.stringify([...dishes].sort()));
  const plan = illustrationPlan(winter, snapshot.names);
  expect(plan.featured).toEqual([...dishes].sort());
  for (const term of [winter.title, "pine", ...dishes])
    expect(plan.prompt).toContain(term);
  expect(plan.prompt).not.toContain("Declined");
  expect(plan.prompt.length).toBeLessThanOrEqual(512);
  expect(menuSnapshot(winter, [...rows].reverse()).key).toBe(snapshot.key);
  expect(
    menuSnapshot({ ...winter, title: "Winter birthday" }, rows).key,
  ).not.toBe(snapshot.key);
  expect(menuSnapshot({ ...winter, theme: "harvest" }, rows).key).not.toBe(
    snapshot.key,
  );
  expect(menuSnapshot(winter, rows.slice(1)).key).not.toBe(snapshot.key);
});

it("reports every complete dish offered in a long-menu quote", () => {
  const names = Array.from({ length: 12 }, (_, i) =>
    `Dish ${i} with ${"seasonal vegetables ".repeat(4)}`.trim(),
  );
  const plan = illustrationPlan(winter, names);
  expect(plan.prompt.length).toBeLessThanOrEqual(512);
  expect(plan.featured.length).toBeGreaterThan(0);
  expect(plan.featured.length).toBeLessThan(names.length);
  expect(plan.prompt.endsWith(JSON.stringify(plan.featured))).toBe(true);
});

it("keeps legacy art visible, checks the event when booking, and hides a superseded painting", async () => {
  const issuer = "https://test.convex.site";
  vi.stubEnv("CONVEX_SITE_URL", issuer);
  try {
    const t = convexTest(schema, import.meta.glob("./**/*.ts"));
    const slug = "a".repeat(32);
    const current = menuSnapshot(winter, [rows[0]]);
    const { owner, eventId } = await t.run(async (ctx) => {
      const owner = await ctx.db.insert("users", { name: "Host" });
      const eventId = await ctx.db.insert("events", {
        ...winter,
        slug,
        owner,
        hostName: "Host",
        when: "",
        description: "",
        address: "",
        partiful: "",
        plus: false,
        cards: 1,
        count: 1,
      });
      await ctx.db.insert("replies", {
        eventId,
        ...rows[0],
        category: "Dessert",
        companion: null,
        person: { name: "Sample", avatar: "Poppy", color: "#ffd4dc" },
      });
      const image = await ctx.storage.store(new Blob(["original"]));
      await ctx.db.insert("menuArt", {
        eventId,
        image,
        imageKey: current.legacyKey,
      });
      return { owner, eventId };
    });
    const host = t.withIdentity({ subject: owner, issuer });
    expect((await t.query(api.menuArt.view, { slug }))?.key).toBe(
      current.legacyKey,
    );
    const args = { slug, key: current.key, attempt: crypto.randomUUID() };
    await host.mutation(api.menuArt.reserve, args);
    await expect(host.mutation(api.menuArt.reserve, args)).rejects.toThrow(
      /in progress/i,
    );
    await host.mutation(api.menuArt.track, {slug, attempt: args.attempt, requestId: "new-job"});
    expect((await host.query(api.menuArt.view, {slug}))?.processing).toBe(false);
    await host.mutation(api.menuArt.markProcessing, {slug, requestId: "previous-job"});
    expect((await host.query(api.menuArt.view, {slug}))?.processing).toBe(false);
    await host.mutation(api.menuArt.markProcessing, {slug, requestId: "new-job"});
    expect((await host.query(api.menuArt.view, {slug}))?.processing).toBe(true);
    const image = await t.run((ctx) => ctx.storage.store(new Blob(["new"])));
    await host.mutation(internal.menuArt.attach, {
      slug,
      attempt: args.attempt,
      image,
    });
    expect((await t.query(api.menuArt.view, { slug }))?.key).toBe(current.key);
    await t.run((ctx) => ctx.db.patch(eventId, { theme: "harvest" }));
    expect(await t.query(api.menuArt.view, { slug })).toBeNull();
    await expect(host.mutation(api.menuArt.reserve, args)).rejects.toThrow(
      /changed/i,
    );
  } finally {
    vi.unstubAllEnvs();
  }
});

it("delivers a saved GMI receipt once to the four-dish sample when the host is offline", async () => {
  const t = convexTest(schema, import.meta.glob("./**/*.ts"));
  const sourceSlug = "b".repeat(32);
  await t.run(async (ctx) => {
    const owner = await ctx.db.insert("users", { name: "Test host" });
    await ctx.db.insert("events", {
      ...winter,
      owner,
      slug: sourceSlug,
      luma: "https://luma.com/test",
      hostName: "Test host",
      when: "2026-12-05T18:00",
      address: "Private address",
      description: "Private note",
      partiful: "",
      plus: false,
      count: 0,
      cards: 0,
    });
  });
  const requestId = "test-provider-receipt",
    attempt = crypto.randomUUID();
  const args = { sourceSlug, requestId, attempt };
  const slug = await t.mutation(internal.holidaySample.setUp, args);
  await t.mutation(internal.holidaySample.setUp, args);
  const table = await t.query(api.potlucks.table, { slug });
  expect(table.map((row) => row.dish).sort()).toEqual([...dishes].sort());
  expect((await t.query(api.menuArt.view, { slug }))?.pending).toBe(true);
  vi.stubGlobal("fetch", () =>
    Promise.resolve(
      new Response(
        Uint8Array.from([
          137, 80, 78, 71, 13, 10, 26, 10, 0, 0, 0, 0, 0, 0, 0, 0,
        ]),
      ),
    ),
  );
  try {
    const mediaUrl = "https://example.test/menu.png";
    expect(
      await t.action(internal.holidaySample.receive, {
        requestId: "another-job",
        mediaUrl,
      }),
    ).toBe(false);
    expect(
      await t.action(internal.holidaySample.receive, { requestId, mediaUrl }),
    ).toBe(true);
    const saved = await t.query(api.menuArt.view, { slug });
    expect(saved?.url).toBeTruthy();
    expect(saved?.pending).toBe(false);
    expect(
      await t.action(internal.holidaySample.receive, { requestId, mediaUrl }),
    ).toBe(false);
    expect((await t.query(api.menuArt.view, { slug }))?.url).toBe(saved?.url);
    expect(
      await t.query(api.potlucks.table, { slug: sourceSlug }),
    ).toHaveLength(0);
  } finally {
    vi.unstubAllGlobals();
  }
});

it("keeps provider receipts and automatic menu images under worker control", async () => {
  const issuer = "https://test.convex.site";
  vi.stubEnv("CONVEX_SITE_URL", issuer);
  try {
    const t = convexTest(schema, import.meta.glob("./**/*.ts"));
    const slug = "a".repeat(32);
    const { owner, image } = await t.run(async ctx => {
      const owner = await ctx.db.insert("users", { name: "Host" });
      const eventId = await ctx.db.insert("events", {
        ...winter, slug, owner, hostName: "Host", when: "", description: "",
        address: "", partiful: "", plus: false, cards: 0, count: 0,
      });
      await ctx.db.insert("menuArt", { eventId,
        job: { automatic: true, key: "menu", attempt: "test-attempt", started: Date.now(), requestId: "original" },
      });
      return { owner, image: await ctx.storage.store(new Blob(["test"])) };
    });
    const host = t.withIdentity({ subject: owner, issuer });
    await expect(host.mutation(api.menuArt.track, {slug, attempt:"test-attempt",requestId:"replacement"})).rejects.toThrow();
    await host.mutation(api.menuArt.markProcessing, {slug,requestId:"original"});
    expect(await host.mutation(internal.menuArt.attach,{slug,attempt:"test-attempt",image})).toBe(false);
    const art=await host.query(api.menuArt.view,{slug});
    expect(art?.job?.requestId).toBe("original");
    expect(art?.processing).toBe(false);
    expect(art?.url).toBeNull();
  } finally { vi.unstubAllEnvs(); }
});
