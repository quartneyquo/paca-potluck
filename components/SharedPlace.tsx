"use client";

import { useState, useSyncExternalStore } from "react";
import { useQuery } from "convex/react";
import Link from "next/link";
import { api } from "@/convex/_generated/api";
import { type EventInfo, randomKey, shareOrigin } from "@/lib/potluck";
import CopyButton from "./CopyButton";
import { PlaceCard } from "./PlaceCard";
import RSVP from "./RSVP";
import LumaPlace from "./LumaPlace";
import { useLumaKey } from "@/lib/useLumaKey";

function subscribe(callback: () => void) {
  window.addEventListener("hashchange", callback);
  return () => window.removeEventListener("hashchange", callback);
}
function browserFragment() {
  return window.location.hash;
}
function serverFragment(): string | null {
  return null;
}
function storageKey(slug: string) {
  return "paca.shared-card." + slug;
}

function browserKey(slug: string) {
  try {
    const existing = localStorage.getItem(storageKey(slug));
    if (existing && /^[a-f0-9]{64}$/.test(existing)) return existing;
    const key = randomKey(32);
    localStorage.setItem(storageKey(slug), key);
    return key;
  } catch {
    return randomKey(32);
  }
}

function MySharedCard({
  event,
  fragment,
}: {
  event: EventInfo;
  fragment: string;
}) {
  const edit = new URLSearchParams(fragment.slice(1)).get("edit");
  const [key] = useState(() => edit ?? browserKey(event.slug));
  const own = useQuery(api.sharedCards.myCard, { slug: event.slug, key });
  const [editing, setEditing] = useState(false);
  const sharedUrl = shareOrigin() + "/invite/" + event.slug + "/join";
  const editUrl = sharedUrl + "#edit=" + key;
  function remember() {
    try {
      localStorage.setItem(storageKey(event.slug), key);
    } catch {
      /* The edit link also works with browser storage disabled. */
    }
    window.history.replaceState(null, "", location.pathname + "#edit=" + key);
    window.dispatchEvent(new Event("hashchange"));
  }
  if (own === undefined) return <p role="status">Opening your place card…</p>;
  if (edit !== null && !own)
    return (
      <div className="formStack">
        <h2>Check your edit link</h2>
        <p>Open the complete private link you saved after making your card.</p>
        <a className="textLink" href={sharedUrl}>
          Back to the shared potluck page
        </a>
      </div>
    );
  if (!own && !event.sharedCardsOpen)
    return (
      <div className="formStack">
        <h2>New place cards are closed</h2>
        <p>
          Ask your host to open the potluck link. If you already have a card,
          open your private edit link.
        </p>
      </div>
    );
  if (!own || editing)
    return (
      <>
        {!own && <p>Make yourself a place at the table. No signup needed.</p>}
        <RSVP
          event={event}
          initial={own}
          shared={{ key, create: edit === null }}
          close={() => setEditing(false)}
          saved={remember}
        />
        {!own && (
          <details className="guestImport">
            <summary>Already made a place card?</summary>
            <p>
              Open your private edit link to change it. If you used a Paca
              account,{" "}
              <Link href={"/invite/" + event.slug}>
                sign in on the invitation
              </Link>
              .
            </p>
          </details>
        )}
      </>
    );
  return (
    <div className="formStack">
      <h2>Your place at the table</h2>
      <PlaceCard slug={event.slug} person={own.person} />
      {own.companion && <PlaceCard slug={event.slug} person={own.companion} />}
      <p role="status">
        {own.dish ? (
          <>
            You’re bringing <strong>{own.dish}</strong>.
          </>
        ) : (
          "Your place card is saved."
        )}
      </p>
      <button className="btn red" onClick={() => setEditing(true)}>
        Edit my card and dish
      </button>
      <div className="privateEdit formStack">
        <h3>Keep your edit link</h3>
        <p>
          Save this link to edit from another device. Anyone with it can change
          your card.
        </p>
        <CopyButton value={editUrl} label="Copy my private edit link" />
        <details>
          <summary>Show my edit link</summary>
          <input
            aria-label="My private edit link"
            readOnly
            value={editUrl}
            onFocus={(e) => e.target.select()}
          />
        </details>
      </div>
      <Link className="textLink" href={"/invite/" + event.slug + "/menu"}>
        See the potluck menu →
      </Link>
      <details className="guestImport">
        <summary>Invite someone to add a dish</summary>
        <CopyButton value={sharedUrl} label="Copy shared potluck link" />
      </details>
    </div>
  );
}

export default function SharedPlace({ slug }: { slug: string }) {
  const lumaKey = useLumaKey(slug);
  const event = useQuery(api.potlucks.invite, {
    slug,
    lumaKey: lumaKey || undefined,
  });
  const fragment = useSyncExternalStore(
    subscribe,
    browserFragment,
    serverFragment,
  );
  return (
    <main className="wrap personalPage">
      <section className="panel formStack">
        {event === undefined || fragment === null ? (
          <p role="status">Opening the potluck…</p>
        ) : !event || (!event.partiful && !event.luma) ? (
          <p role="alert">Check the potluck link with your host.</p>
        ) : (
          <>
            <Link className="textLink" href={"/invite/" + slug}>
              ← {event.title}
            </Link>
            {event.luma ? (
              <LumaPlace event={event} />
            ) : (
              <MySharedCard key={fragment} event={event} fragment={fragment} />
            )}
          </>
        )}
      </section>
    </main>
  );
}
