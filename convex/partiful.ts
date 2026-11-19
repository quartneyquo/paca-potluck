import { v } from "convex/values";
import { action } from "./_generated/server";
import { hostId, fail } from "./model";
import {
  partifulLink,
  partifulImage,
  type PartifulDetails,
} from "../lib/partiful";

function plain(value: unknown, limit: number): string {
  return typeof value === "string" ? value.trim().slice(0, limit) : "";
}

function pacificDate(value: unknown) {
  if (typeof value !== "string" || !/(Z|[+-]\d\d:\d\d)$/i.test(value))
    return "";
  const time = new Date(value);
  if (!Number.isFinite(time.getTime())) return "";
  const parts = new Intl.DateTimeFormat("en-US", {
    timeZone: "America/Los_Angeles",
    year: "numeric",
    month: "2-digit",
    day: "2-digit",
    hour: "2-digit",
    minute: "2-digit",
    hourCycle: "h23",
  }).formatToParts(time);
  const p = Object.fromEntries(parts.map(({ type, value }) => [type, value]));
  return p.year + "-" + p.month + "-" + p.day + "T" + p.hour + ":" + p.minute;
}

export const preview = action({
  args: { link: v.string() },
  handler: async (ctx, { link }): Promise<PartifulDetails | null> => {
    if (!(await hostId(ctx))) fail("Sign in to link your Partiful invitation.");
    const url = partifulLink(link);
    if (!url) fail("Paste a Partiful event link.");
    const controller = new AbortController();
    const timeout = setTimeout(() => controller.abort(), 5500);
    try {
      const res = await fetch(url, {
        redirect: "error",
        signal: controller.signal,
        headers: { Accept: "text/html" },
      });
      if (
        !res.ok ||
        !res.headers.get("content-type")?.includes("text/html") ||
        !res.body
      )
        return null;
      const reader = res.body.getReader();
      const decoder = new TextDecoder();
      let size = 0,
        html = "";
      while (true) {
        const { done, value } = await reader.read();
        if (done) break;
        size += value.length;
        if (size > 1_500_000) {
          await reader.cancel();
          return null;
        }
        html += decoder.decode(value, { stream: true });
      }
      html += decoder.decode();
      const data = html.match(
        /<script\b[^>]*\bid=["']__NEXT_DATA__["'][^>]*>([\s\S]*?)<\/script>/i,
      );
      if (!data) return null;
      const page = JSON.parse(data[1])?.props?.pageProps;
      const event = page?.event;
      if (
        !event ||
        page.passwordRequired ||
        event.id !== url.split("/").pop() ||
        event.visibility !== "public"
      )
        return null;
      const place = page.structuredEventLocationJsonLd?.address;
      const address =
        typeof place === "string"
          ? place
          : [
              place?.streetAddress,
              place?.addressLocality,
              place?.addressRegion,
              place?.postalCode,
            ]
              .filter((x) => typeof x === "string" && x)
              .join(", ");
      const hosts =
        event.showHostList && Array.isArray(page.hosts)
          ? page.hosts
              .map((h: { name?: string } | null) => plain(h?.name, 60))
              .filter(Boolean)
              .join(", ")
          : "";
      const imageTag =
        html.match(/<meta\b[^>]*\bproperty=["']og:image["'][^>]*>/i)?.[0] ?? "";
      const image = imageTag
        .match(/\bcontent=["']([^"']+)["']/i)?.[1]
        ?.replace(/&amp;/g, "&");
      return {
        title: plain(event.title, 90),
        when: pacificDate(event.startDate),
        hostName: plain(hosts, 60),
        address: plain(address, 250),
        description: plain(event.description, 1200),
        cover: partifulImage(image),
      };
    } catch {
      return null;
    } finally {
      clearTimeout(timeout);
    }
  },
});
