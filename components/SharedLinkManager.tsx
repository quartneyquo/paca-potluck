"use client";

import { useState, useSyncExternalStore } from "react";
import { useMutation } from "convex/react";
import { api } from "@/convex/_generated/api";
import { type EventInfo, message, shareOrigin } from "@/lib/potluck";
import CopyButton from "./CopyButton";

export default function SharedLinkManager({ event }: { event: EventInfo }) {
  const setOpen = useMutation(api.sharedCards.setOpen);
  const origin = useSyncExternalStore(
    () => () => {},
    () => window.location.origin,
    () => "",
  );
  const url = origin ? shareOrigin() + "/invite/" + event.slug + "/join" : "";
  const local =
    !process.env.NEXT_PUBLIC_SITE_URL &&
    !!origin &&
    ["localhost", "127.0.0.1", "[::1]"].includes(new URL(origin).hostname);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");
  return (
    <div className="formStack">
      <div>
        <span className="eyebrow">HOST TOOLS</span>
        <h2>One link for your potluck</h2>
      </div>
      <p>
        Put this link in the <strong>Custom link or text</strong> field on your
        Partiful event. Guests can enter their name, choose a character, and add a
        dish.
      </p>
      <p className="sharedHint">
        Anyone with the link can make a place card. Keep attendance and
        cancellations on Partiful.
      </p>
      {event.sharedCardsOpen && origin && (
        <>
          <label className="field">
            Shared potluck link
            <input readOnly value={url} onFocus={(e) => e.target.select()} />
          </label>
          <div className="actions">
            <CopyButton value={url} label="Copy shared link" share />
            <a className="textLink" href={url} target="_blank" rel="noreferrer">
              Preview guest flow →
            </a>
          </div>
        </>
      )}
      {local && (
        <p className="sharedHint">
          This local preview opens on your computer. Publish the app to get a
          link guests can open on their phones.
        </p>
      )}
      <button
        type="button"
        className={event.sharedCardsOpen ? "textLink" : "btn red"}
        disabled={busy}
        onClick={async () => {
          setBusy(true);
          setError("");
          try {
            await setOpen({ slug: event.slug, open: !event.sharedCardsOpen });
          } catch (err) {
            setError(message(err));
          } finally {
            setBusy(false);
          }
        }}
      >
        {busy
          ? "Saving…"
          : event.sharedCardsOpen
            ? "Close new place cards"
            : "Open shared potluck link"}
      </button>
      {!event.sharedCardsOpen && (
        <p className="sharedHint">
          Guests with a private edit link can update their saved card.
        </p>
      )}
      {error && (
        <p className="error" role="alert">
          {error}
        </p>
      )}
    </div>
  );
}
