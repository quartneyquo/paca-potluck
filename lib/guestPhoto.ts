import { makeFunctionReference } from "convex/server";
import { useQuery } from "convex/react";
import { api } from "@/convex/_generated/api";
import type { Person } from "./potluck";
import { useLumaKey } from "./useLumaKey";

export function useGuestPhoto(slug: string, id: Person["photoId"]) {
  const key = useLumaKey(slug);
  return useQuery(
    api.guestPhotos.portrait,
    id ? { slug, id, lumaKey: key || undefined } : "skip",
  );
}

const characterView = makeFunctionReference<"query",
  {slug: string; id: NonNullable<Person["characterId"]>; lumaKey?: string},
  {state: "submitting" | "queued" | "processing" | "failed" | "ready" | "unfunded"; url: string | null} | null
>("characters:view");
export function useCharacterPortrait(slug: string, id: Person["characterId"]) {
  const key = useLumaKey(slug);
  return useQuery(characterView,id ? {slug,id,lumaKey:key || undefined} : "skip");
}

export async function cropPortrait(file: File) {
  if (
    !["image/png", "image/jpeg", "image/webp"].includes(file.type) ||
    file.size > 12 * 1024 * 1024
  )
    throw Error("Choose a JPG, PNG or WebP under 12 MB.");
  const url = URL.createObjectURL(file);
  try {
    const image = new Image();
    image.src = url;
    await image.decode();
    const canvas = document.createElement("canvas");
    canvas.width = canvas.height = 256;
    const ctx = canvas.getContext("2d");
    if (!ctx) throw Error();
    const side = Math.min(image.naturalWidth, image.naturalHeight);
    ctx.fillStyle = "#fff5df";
    ctx.fillRect(0, 0, 256, 256);
    ctx.drawImage(
      image,
      (image.naturalWidth - side) / 2,
      (image.naturalHeight - side) / 2,
      side,
      side,
      0,
      0,
      256,
      256,
    );
    for (const quality of [0.85, 0.7, 0.55, 0.35]) {
      const jpeg = canvas.toDataURL("image/jpeg", quality);
      if (jpeg.startsWith("data:image/jpeg;base64,") && jpeg.length <= 48000)
        return jpeg;
    }
    throw Error();
  } catch {
    throw Error("This photo couldn’t be read. Try another JPG, PNG or WebP.");
  } finally {
    URL.revokeObjectURL(url);
  }
}
