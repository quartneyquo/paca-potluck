// Keep tracking parameters, fragments and credentials out of shared invites.
export function partifulLink(value: string): string {
  const match = value
    .trim()
    .match(
      /^(?:https:\/\/)?(?:www\.)?partiful\.com\/e\/([a-zA-Z0-9_-]{1,120})\/?(?:[?#][^\s]*)?$/i,
    );
  return match ? "https://partiful.com/e/" + match[1] : "";
}

export function partifulImage(value: unknown): string {
  if (typeof value !== "string" || value.length > 2048) return "";
  try {
    const url = new URL(value);
    return url.origin === "https://partiful.imgix.net" &&
      !url.username &&
      !url.password
      ? url.href
      : "";
  } catch {
    return "";
  }
}

export type PartifulDetails = {
  title: string;
  when: string;
  hostName: string;
  address: string;
  description: string;
  cover: string;
};
