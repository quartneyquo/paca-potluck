type EventName = "page_view" | "potluck_created" | "rsvp_confirmed" | "guest_card_created";
type PotluckSource = "paca" | "partiful" | "luma";

export function reportPath(path: string) {
  if (["/", "/host", "/host/connect", "/sample/menu"].includes(path)) return path;
  const invite = /^\/invite\/[^/]+(?:\/(join|menu|place))?\/?$/.exec(path);
  return invite ? "/invite" + (invite[1] ? "/" + invite[1] : "") : "/other";
}

type Hit = { name: EventName; path: string; source?: PotluckSource };
let deliver: ((hit: Hit) => void) | undefined;
const pending: Hit[] = [];

export function track(name: EventName, source?: PotluckSource) {
  const measurementId = process.env.NEXT_PUBLIC_GA_MEASUREMENT_ID;
  if (!measurementId || !/^G-[A-Z0-9]+$/.test(measurementId) ||
      location.hostname !== "potluck.courtneyko.com" ||
      (navigator as Navigator & {globalPrivacyControl?: boolean}).globalPrivacyControl) return;

  const hit = { name, path: reportPath(location.pathname), source };
  if (deliver) return deliver(hit);
  pending.push(hit);
  if (pending.length !== 1) return;

  // The tag sees a static document, never the guest form, invite URL, or OAuth callback.
  const frame = document.createElement("iframe");
  frame.hidden = true;
  frame.title = "Site analytics";
  frame.referrerPolicy = "no-referrer";
  frame.onload = () => {
    deliver = event => frame.contentWindow?.postMessage({ measurementId, ...event }, location.origin);
    pending.splice(0).forEach(deliver);
  };
  frame.src = "/analytics-frame.html";
  document.body.appendChild(frame);
}
