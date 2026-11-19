import { ConvexError } from "convex/values";
import type { FunctionReturnType } from "convex/server";
import type { api } from "@/convex/_generated/api";
export type EventInfo = NonNullable<
  FunctionReturnType<typeof api.potlucks.invite>
>;
export type Reply = NonNullable<
  FunctionReturnType<typeof api.potlucks.myReply>
>;
export type Person = Reply["person"];
export const alpacas = [
  "Maple",
  "Biscuit",
  "Sage",
  "Poppy",
  "Juniper",
  "Honey",
] as const;
export const colors = [
  ["Cream", "#fff4e0"],
  ["Peach", "#ffd9bf"],
  ["Rose", "#ffd4dc"],
  ["Sage", "#d4e4c7"],
  ["Sky", "#cee6f1"],
  ["Lilac", "#e4d9f4"],
];
export type InviteDraft = {
  link: string;
  title: string;
  when: string;
  linked: boolean;
};
export function randomKey(bytes = 16) {
  return Array.from(crypto.getRandomValues(new Uint8Array(bytes)), (c) =>
    c.toString(16).padStart(2, "0"),
  ).join("");
}
export function shareOrigin() {
  const origin = process.env.NEXT_PUBLIC_SITE_URL || window.location.origin;
  return origin === "https://paca-potluck.vercel.app"
    ? "https://potluck.courtneyko.com"
    : origin;
}
export function dateLabel(when: string) {
  return (
    new Intl.DateTimeFormat("en-US", {
      weekday: "short",
      month: "short",
      day: "numeric",
      year: "numeric",
      hour: "numeric",
      minute: "2-digit",
      timeZone: "UTC",
    }).format(new Date(when + "Z")) + " PT"
  );
}
export function message(error: unknown) {
  return error instanceof ConvexError
    ? String(error.data)
    : error instanceof Error && error.name === "NotAllowedError"
      ? "Passkey sign-in was cancelled. Try again when you’re ready."
      : "Something went wrong. Please try again.";
}
export function ink(hex: string) {
  const values = hex
    .slice(1)
    .match(/../g)!
    .map((s) => parseInt(s, 16) / 255)
    .map((v) => (v <= 0.04045 ? v / 12.92 : ((v + 0.055) / 1.055) ** 2.4));
  return values[0] * 0.2126 + values[1] * 0.7152 + values[2] * 0.0722 > 0.179
    ? "#241d19"
    : "#ffffff";
}
