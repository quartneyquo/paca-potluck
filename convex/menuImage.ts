import { fail } from "./model";

export function menuImage(bytes: ArrayBuffer) {
  const b = new Uint8Array(bytes);
  if (b.length > 5_000_000 || b.length < 12) fail("Invalid illustration.");
  const type =
    b[0] === 255 && b[1] === 216 && b[2] === 255
      ? "image/jpeg"
      : [137, 80, 78, 71, 13, 10, 26, 10].every((n, i) => b[i] === n)
        ? "image/png"
        : String.fromCharCode(...b.slice(0, 4)) === "RIFF" &&
            String.fromCharCode(...b.slice(8, 12)) === "WEBP"
          ? "image/webp"
          : "";
  if (!type) fail("Unsupported illustration format.");
  return new Blob([bytes], { type });
}
