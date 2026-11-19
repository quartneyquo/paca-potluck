export function lumaLink(value: string) {
  try {
    const url = new URL(value.trim());
    if (
      url.protocol !== "https:" ||
      !["lu.ma", "luma.com"].includes(url.hostname) ||
      url.username ||
      url.password ||
      url.port
    )
      return "";
    if (!/^\/[\w-]+(?:\/[\w-]+)?\/?$/.test(url.pathname)) return "";
    return "https://luma.com" + url.pathname.replace(/\/$/, "");
  } catch {
    return "";
  }
}
export function lumaImage(value: unknown) {
  if (typeof value !== "string") return "";
  try {
    const url = new URL(value);
    return url.protocol === "https:" &&
      url.hostname === "images.lumacdn.com" &&
      !url.username &&
      !url.password && !url.port
      ? url.href
      : "";
  } catch {
    return "";
  }
}
export function object(value: unknown): Record<string, unknown> {
  return value && typeof value === "object" && !Array.isArray(value)
    ? (value as Record<string, unknown>)
    : {};
}
export function text(value: unknown, max = 1200) {
  return typeof value === "string" ? value.trim().slice(0, max) : "";
}
export function normalizeEmail(value: string) {
  const email = value.trim().toLowerCase();
  if (email.length > 254 || !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email))
    throw new Error("Enter a valid email address.");
  return email;
}
export async function digest(value: string) {
  const bytes = await crypto.subtle.digest(
    "SHA-256",
    new TextEncoder().encode(value),
  );
  return Array.from(new Uint8Array(bytes), (x) =>
    x.toString(16).padStart(2, "0"),
  ).join("");
}
export function eventDetails(value: unknown) {
  const e = object(value),
    address = object(e.geo_address_json);
  if (
    e.access !== "manage" ||
    !/^evt-[\w-]+$/.test(text(e.id)) ||
    !text(e.name) ||
    !Number.isFinite(Date.parse(text(e.start_at)))
  )
    throw new Error("Choose a Luma event managed by the connected calendar.");
  const date = new Date(text(e.start_at));
  const parts = Object.fromEntries(
    new Intl.DateTimeFormat("en-CA", {
      timeZone: "America/Los_Angeles",
      year: "numeric",
      month: "2-digit",
      day: "2-digit",
      hour: "2-digit",
      minute: "2-digit",
      hourCycle: "h23",
    })
      .formatToParts(date)
      .map((p) => [p.type, p.value]),
  );
  return {
    lumaId: text(e.id, 100),
    luma: lumaLink(text(e.url)),
    title: text(e.name, 90),
    when: `${parts.year}-${parts.month}-${parts.day}T${parts.hour}:${parts.minute}`,
    address: text(address.full_address || address.address, 250),
    description: text(e.description_md || e.description, 1200),
    linkedCover: lumaImage(e.cover_url),
    plus: e.can_register_for_multiple_tickets === true,
    // Paca always requires a verified registration for imported location and guest content.
    hostName: Array.isArray(e.hosts)
      ? e.hosts
          .map((h) => text(object(h).name, 60))
          .filter(Boolean)
          .join(", ")
          .slice(0, 60)
      : "",
  };
}
export function guestDetails(value: unknown) {
  const g = object(value);
  if (!text(g.id) || !text(g.user_email) || !text(g.approval_status))
    throw new Error("Luma returned an incomplete guest record.");
  return {
    lumaGuestId: text(g.id, 100),
    email: normalizeEmail(text(g.user_email, 254)),
    name:
      text(
        g.user_name ||
          [g.user_first_name, g.user_last_name].filter(Boolean).join(" "),
        60,
      ) || "Guest",
    status: text(g.approval_status, 40),
    tickets: Array.isArray(g.event_tickets)
      ? Math.min(100, g.event_tickets.length)
      : 0,
  };
}
export async function verifyLumaSignature(
  secret: string,
  header: string,
  body: string,
  now: number,
) {
  const fields = Object.fromEntries(
    header.split(",").map((part) => {
      const at = part.indexOf("=");
      return [part.slice(0, at).trim(), part.slice(at + 1).trim()];
    }),
  );
  const timestamp = Number(fields.t);
  if (
    !Number.isInteger(timestamp) ||
    Math.abs(now / 1000 - timestamp) > 300 ||
    !/^[a-f0-9]{64}$/.test(fields.v1 || "")
  )
    return false;
  const key = await crypto.subtle.importKey(
    "raw",
    new TextEncoder().encode(secret),
    { name: "HMAC", hash: "SHA-256" },
    false,
    ["verify"],
  );
  const signature = Uint8Array.from(fields.v1.match(/../g)!, (s) =>
    parseInt(s, 16),
  );
  return crypto.subtle.verify(
    "HMAC",
    key,
    signature,
    new TextEncoder().encode(`${fields.t}.${body}`),
  );
}

export function contactPhoto(response: unknown, userId: string): string | null {
  const contacts = object(response).entries;
  if (!userId || !Array.isArray(contacts)) return null;
  const contact = contacts.map(object).find(row => row.user_id === userId);
  return lumaImage(contact?.avatar_url) || null;
}
