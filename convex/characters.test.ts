/// <reference types="vite/client" />
import { convexTest } from "convex-test";
import { afterEach, expect, it, vi } from "vitest";
import schema from "./schema";
import { api, internal } from "./_generated/api";
import { mascotReference } from "../lib/menu";

afterEach(() => {
  vi.useRealTimers();
  vi.unstubAllEnvs();
  vi.unstubAllGlobals();
});

it("draws guest and plus-one characters, preserves their identity across dish edits, and guards new and superseded images", async () => {
  vi.useFakeTimers();
  vi.stubEnv("GMI_API_KEY", "test-only");
  const t = convexTest(schema, import.meta.glob("./**/*.ts"));
  const slug = "a".repeat(32);
  const eventId = await t.run((ctx) =>
    ctx.db.insert("events", {
      slug,
      owner: "host",
      hostName: "Host",
      title: "Potluck",
      theme: "harvest",
      when: "",
      address: "",
      description: "",
      partiful: "https://partiful.com/e/example",
      sharedCardsOpen: true,
      plus: true,
      count: 0,
      cards: 0,
    }),
  );
  await t.mutation(internal.characters.configure, { slug, enabled: true });
  const base = {
    slug,
    key: "b".repeat(64),
    create: true,
    going: true,
    dish: "Pie",
    category: "Dessert" as const,
  };
  const person = {
    name: "Avery",
    color: "#fff4e0",
    avatar: "Maple" as const,
    character: "A red panda baker",
  };
  const guest = { ...person, name: "Kai", character: "A robot with a whisk" };
  const prompts: string[] = [];
  vi.stubGlobal(
    "fetch",
    vi.fn(async (input: string | URL, opts?: RequestInit) => {
      const url = String(input);
      if (url.includes("/models/"))
        return Response.json({ price_info: { price: 35000, unit: "image" } });
      if (url.endsWith("/requests")) {
        const body = JSON.parse(String(opts?.body));
        expect(body.payload).toMatchObject({
          aspect_ratio: "1:1",
          image_output_format: "jpeg",
          image: [mascotReference],
        });
        prompts.push(body.payload.prompt);
        return Response.json({ request_id: "portrait-" + prompts.length });
      }
      if (url.includes("/requests/"))
        return Response.json({
          request_id: url.split("/").pop(),
          status: "success",
          outcome: {
            media_urls: [
              { url: "https://storage.googleapis.com/test/portrait.jpg" },
            ],
          },
        });
      return new Response(
        Uint8Array.from([255, 216, 255, 224, 0, 4, 0, 0, 0, 0, 255, 217]),
      );
    }),
  );
  await t.mutation(api.sharedCards.save, { ...base, person, companion: guest });
  const own = await t.query(api.sharedCards.myCard, { slug, key: base.key });
  const id = own!.person.characterId!,
    other = own!.companion!.characterId!;
  await vi.advanceTimersByTimeAsync(1);
  await t.finishInProgressScheduledFunctions();
  expect(prompts).toHaveLength(2);
  expect(prompts.join(" ")).toContain("A robot with a whisk");
  expect(prompts.join(" ")).not.toContain("Avery");
  await vi.advanceTimersByTimeAsync(6500);
  await t.finishInProgressScheduledFunctions();
  expect((await t.query(api.characters.view, { slug, id }))?.url).toBeTruthy();
  expect((await t.query(api.characters.view, { slug, id: other }))?.state).toBe(
    "ready",
  );
  await t.mutation(api.sharedCards.save, {
    ...base,
    dish: "Soup",
    person: { ...person, color: "#ffeeee", characterId: other },
    companion: guest,
  });
  expect(
    (await t.query(api.sharedCards.myCard, { slug, key: base.key }))?.person
      .characterId,
  ).toBe(id);
  await vi.advanceTimersByTimeAsync(1);
  await t.finishInProgressScheduledFunctions();
  expect(prompts).toHaveLength(2);
  await t.mutation(api.sharedCards.save, {
    ...base,
    person: { ...person, character: "" },
    companion: null,
  });
  expect(await t.query(api.characters.view, { slug, id })).toBeNull();
  expect(await t.query(api.characters.view, { slug, id: other })).toBeNull();
  expect((await t.run((ctx) => ctx.db.get(eventId)))?.portraitsUsed).toBe(2);
});
