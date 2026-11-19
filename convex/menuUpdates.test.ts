/// <reference types="vite/client" />
import { convexTest } from "convex-test";
import { afterEach, expect, it, vi } from "vitest";
import schema from "./schema";
import { api, internal } from "./_generated/api";
import { mascotReference } from "../lib/menu";

afterEach(() => {
  vi.useRealTimers();
  vi.unstubAllGlobals();
  vi.unstubAllEnvs();
});

it("groups real guest saves, polls queued and processing, publishes current art, and enforces the event allowance", async () => {
  vi.useFakeTimers();
  vi.stubEnv("GMI_API_KEY", "test-only");
  const t = convexTest(schema, import.meta.glob("./**/*.ts"));
  const slug = "f".repeat(32);
  await t.run(async (ctx) => {
    await ctx.db.insert("events", {
      slug,
      owner: "host",
      hostName: "host",
      title: "Winter dinner",
      theme: "winter",
      when: "2026-12-05",
      address: "",
      description: "",
      plus: false,
      partiful: "https://partiful.com/e/test",
      sharedCardsOpen: true,
      count: 0,
      cards: 0,
    });
  });
  const save = (key: string, dish: string, name = "Friend") =>
    t.mutation(api.sharedCards.save, {
      slug,
      key: key.repeat(64),
      create: true,
      person: { name, avatar: "Poppy", color: "#ffd4dc" },
      companion: null,
      going: true,
      dish,
      category: "Dessert",
    });
  const submissions: string[] = [];
  const statuses = ["dispatched", "processing", "success"];
  vi.stubGlobal(
    "fetch",
    vi.fn(async (u: string | URL, init?: RequestInit) => {
      const url = String(u);
      if (url.includes("/models/"))
        return Response.json({ price_info: { price: 35000, unit: "image" } });
      if (url.endsWith("/requests")) {
        expect(init?.headers).toMatchObject({
          Authorization: "Bearer test-only",
        });
        const payload = JSON.parse(String(init?.body)).payload;
        expect(payload.image).toEqual([mascotReference]);
        submissions.push(payload.prompt);
        return Response.json({ request_id: "test-id" });
      }
      if (url.endsWith("/requests/test-id"))
        return Response.json({
          request_id: "test-id",
          status: statuses.shift(),
          outcome: {
            media_urls: [
              { url: "https://storage.googleapis.com/test/art.png" },
            ],
          },
        });
      return new Response(
        Uint8Array.from([137, 80, 78, 71, 13, 10, 26, 10, 0, 0, 0, 0, 0, 0]),
      );
    }),
  );
  const advance = async (ms: number) => {
    await vi.advanceTimersByTimeAsync(ms);
    await t.finishInProgressScheduledFunctions();
  };
  await save("a", "Sugar cookies");
  expect(await t.query(api.menuUpdates.status, { slug })).toBeNull();
  await t.mutation(internal.menuUpdates.enable, { slug, limit: 1 });
  await advance(90_000);
  await save("b", "Apple cake");
  await advance(31_000);
  expect(submissions).toHaveLength(0);
  await advance(90_000);
  await advance(1);
  expect(submissions).toHaveLength(1);
  expect(submissions[0]).toContain("Sugar cookies");
  expect(submissions[0]).toContain("Apple cake");
  expect(submissions[0]).not.toContain("Friend");
  for (const status of ["Queued at GMI.", "GMI is painting your menu."]) {
    await advance(15_001);
    expect((await t.query(api.menuUpdates.status, { slug }))?.message).toBe(
      status,
    );
  }
  await advance(15_001);
  const art = await t.query(api.menuArt.view, { slug });
  expect(art?.url).toBeTruthy();
  await save("a", "Sugar cookies", "New name");
  await advance(121_000);
  expect((await t.query(api.menuArt.view, { slug }))?.url).toBe(art?.url);
  await save("a", "Pear cake");
  await advance(121_000);
  expect(submissions).toHaveLength(1);
});

it("blocks a price increase before submitting a paid request", async () => {
  vi.stubEnv("GMI_API_KEY", "test-only");
  const fetcher = vi.fn(async () =>
    Response.json({ price_info: { price: 35001, unit: "image" } }),
  );
  vi.stubGlobal("fetch", fetcher);
  const t = convexTest(schema, import.meta.glob("./**/*.ts"));
  await expect(
    t.action(internal.gmiImages.checkConnection, {}),
  ).rejects.toThrow(/price/);
  expect(fetcher).toHaveBeenCalledTimes(1);
});
