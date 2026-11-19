/// <reference types="vite/client" />
import { expect, it } from "vitest";
import { convexTest } from "convex-test";
import schema from "./schema";
import { api } from "./_generated/api";

it("saves a portrait with its place card, preserves it on edits and removes it on request", async () => {
  const t = convexTest(schema, import.meta.glob("./**/*.ts"));
  const slug = "7".repeat(32),
    key = "a".repeat(64);
  const eventId = await t.run((ctx) =>
    ctx.db.insert("events", {
      slug,
      owner: "fixture",
      title: "Test table",
      theme: "winter",
      hostName: "Host",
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
  const person = { name: "Maya", avatar: "Biscuit" as const, color: "#ffd9bf" };
  const data =
    "data:image/jpeg;base64," +
    btoa(String.fromCharCode(255, 216, 255, 224, 0, 4, 0, 0, 255, 217));
  const fields = {
    slug,
    key,
    create: true,
    person,
    companion: { ...person, name: "Guest" },
    going: true,
    dish: "Cornbread",
    category: "Side" as const,
  };
  await t.mutation(api.sharedCards.save, {
    ...fields,
    guestPhoto: data,
    companionPhoto: data,
  });
  const own = await t.query(api.sharedCards.myCard, { slug, key });
  const id = own!.person.photoId!,
    companionId = own!.companion!.photoId!;
  expect(await t.query(api.guestPhotos.portrait, { slug, id })).toBe(data);
  expect(
    await t.query(api.guestPhotos.portrait, { slug: "wrong", id }),
  ).toBeNull();
  await t.mutation(api.sharedCards.save, {
    ...fields,
    create: false,
    dish: "Brown butter cornbread",
  });
  expect(
    (await t.query(api.sharedCards.myCard, { slug, key }))?.person.photoId,
  ).toBe(id);
  // A second guest cannot attach someone else's stored image by submitting its id.
  await t.mutation(api.sharedCards.save, {
    ...fields,
    key: "b".repeat(64),
    person: { ...person, photoId: id },
    companion: null,
  });
  expect(
    (await t.query(api.sharedCards.myCard, { slug, key: "b".repeat(64) }))
      ?.person.photoId,
  ).toBeUndefined();
  await expect(
    t.mutation(api.sharedCards.save, {
      ...fields,
      guestPhoto: "https://example.test/photo",
    }),
  ).rejects.toThrow(/portrait/);
  await t.run((ctx) =>
    ctx.db.patch(eventId, { luma: "https://luma.com/private" }),
  );
  expect(await t.query(api.guestPhotos.portrait, { slug, id })).toBeNull();
  await t.run((ctx) => ctx.db.patch(eventId, { luma: undefined }));
  await t.mutation(api.sharedCards.save, {
    ...fields,
    create: false,
    guestPhoto: null,
    companion: null,
  });
  expect(await t.query(api.guestPhotos.portrait, { slug, id })).toBeNull();
  expect(await t.run((ctx) => ctx.db.get(companionId))).toBeNull();
});
