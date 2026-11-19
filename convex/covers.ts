import { action, internalMutation } from "./_generated/server";
import type { ActionCtx } from "./_generated/server";
import { internal } from "./_generated/api";
import { v } from "convex/values";
import { clean, fail, hostId, owned } from "./model";

function mime(bytes: Uint8Array) {
  if (bytes[0] === 255 && bytes[1] === 216 && bytes[2] === 255)
    return "image/jpeg";
  if ([137, 80, 78, 71, 13, 10, 26, 10].every((x, i) => bytes[i] === x))
    return "image/png";
  if (
    String.fromCharCode(...bytes.slice(0, 4)) === "RIFF" &&
    String.fromCharCode(...bytes.slice(8, 12)) === "WEBP"
  )
    return "image/webp";
  fail("Choose a JPG, PNG or WebP image.");
}
async function apply(ctx: ActionCtx, slug: string, bytes: ArrayBuffer) {
  const cover = await ctx.storage.store(
    new Blob([bytes], { type: mime(new Uint8Array(bytes)) }),
  );
  try {
    await ctx.runMutation(internal.potlucks.setCover, { slug, cover });
  } catch (error) {
    await ctx.storage.delete(cover);
    throw error;
  }
}
export const upload = action({
  args: { slug: v.string(), bytes: v.bytes() },
  handler: async (ctx, { slug, bytes }) => {
    await ctx.runQuery(internal.potlucks.checkHost, { slug });
    if (!bytes.byteLength || bytes.byteLength > 900_000)
      fail("Choose a smaller cover image.");
    await apply(ctx, slug, bytes);
  },
});
export const reserve = internalMutation({
  args: { slug: v.string(), key: v.string() },
  handler: async (ctx, { slug, key }) => {
    const e = await owned(ctx, slug);
    if (e.generation?.key === key)
      fail("This generation was already requested.");
    if (e.generation && Date.now() - e.generation.started < 180000)
      fail("Wait three minutes before requesting another cover.");
    await ctx.db.patch("events", e._id, {
      generation: { key, started: Date.now() },
    });
  },
});
export const generate = action({
  args: { slug: v.string(), prompt: v.string(), key: v.string() },
  handler: async (ctx, a) => {
    const identity = await hostId(ctx);
    if (
      !process.env.GMI_API_KEY ||
      !identity ||
      identity !== process.env.GMI_HOST_USER_ID
    )
      fail("GMI cover generation is unavailable for this host.");
    const prompt = clean(a.prompt, 1400, "the cover prompt", true);
    if (!/^[a-f0-9]{32}$/.test(a.key)) fail("Invalid cover request.");
    await ctx.runMutation(internal.covers.reserve, {
      slug: a.slug,
      key: a.key,
    });
    const response = await fetch(
      "https://console.gmicloud.ai/api/v1/ie/requestqueue/apikey/requests/v1/models/gemini-3-pro-image:generateContent",
      {
        method: "POST",
        headers: {
          Authorization: "Bearer " + process.env.GMI_API_KEY,
          "Content-Type": "application/json",
        },
        body: JSON.stringify({
          contents: [{ role: "user", parts: [{ text: prompt }] }],
          generationConfig: {
            imageConfig: {
              aspectRatio: "16:9",
              imageSize: "1K",
              imageOutputOptions: { mimeType: "image/jpeg" },
            },
          },
        }),
      },
    );
    if (!response.ok)
      fail(
        "GMI could not return a cover. Check your GMI job history before trying again.",
      );
    const result = await response.json();
    const parts = result.candidates?.[0]?.content?.parts as
      | { inlineData?: { data?: string } }[]
      | undefined;
    const image = parts?.find((p) => p.inlineData?.data)?.inlineData?.data;
    if (!image || image.length > 12_000_000)
      fail("GMI returned no usable cover. Check your GMI job history.");
    await apply(
      ctx,
      a.slug,
      Uint8Array.from(atob(image), (c) => c.charCodeAt(0)).buffer,
    );
  },
});
