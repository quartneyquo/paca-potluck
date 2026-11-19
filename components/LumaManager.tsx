"use client";
import { useMutation, usePaginatedQuery, useQuery } from "convex/react";
import { useState } from "react";
import { api } from "@/convex/_generated/api";
import { EventInfo, message, shareOrigin } from "@/lib/potluck";
import { useCharacterPortrait, useGuestPhoto } from "@/lib/guestPhoto";
import type { Person } from "@/lib/potluck";
import CopyButton from "./CopyButton";
function RosterPhoto({ slug, id, url, characterId }: { slug: string; characterId?: Person["characterId"]; id?: Person["photoId"]; url?: string }) {
  const saved = useGuestPhoto(slug, id);
  const portrait = useCharacterPortrait(slug, characterId);
  const photo = portrait?.url || (id ? saved : url);
  const [failed, setFailed] = useState<string>();
  return photo && failed !== photo ? <img className="rosterPhoto" alt="" src={photo} onError={() => setFailed(photo)} referrerPolicy="no-referrer" loading="lazy" /> : null;
}

export default function LumaManager({ event }: { event: EventInfo }) {
  const status = useQuery(api.lumaData.status, { slug: event.slug });
  const roster = usePaginatedQuery(api.lumaData.hostRoster, { slug: event.slug }, { initialNumItems: 25 });
  const sync = useMutation(api.lumaData.requestSync);
  const [error, setError] = useState("");
  return (
    <section className="panel formStack">
      <span className="eyebrow">LUMA CONNECTION</span>
      <h2>One link for your whole table</h2>
      <p>
        Add this link to your Luma event. Approved guests use their RSVP email
        to choose a character and add their dish.
      </p>
      <CopyButton
        label="Copy Luma potluck link"
        value={shareOrigin() + "/invite/" + event.slug + "/join"}
      />
      <p role="status">
        {!status ? "Loading sync status…" : status.syncing
          ? "Syncing the Luma guest list…"
          : status?.lastSynced
            ? "Last synced " + new Date(status.lastSynced).toLocaleString()
            : "Waiting for the first guest sync."}
      </p>
      {status?.periodic && <p className="sharedHint">RSVPs refresh automatically every 2–3 minutes. Use Sync now for an immediate refresh.</p>}
      {status && !status.periodic && !status.webhookAt && (
        <p className="sharedHint">
          No webhook updates received yet. Finish webhook activation to pick up
          future RSVPs automatically.
        </p>
      )}
      <button
        className="btn"
        disabled={status?.syncing}
        onClick={async () => {
          setError("");
          try {
            await sync({ slug: event.slug });
          } catch (e) {
            setError(message(e));
          }
        }}
      >
        Sync now
      </button>
      {(error || status?.error) && (
        <p className="error" role="alert">
          {error || status?.error}
        </p>
      )}
      <section id="luma-guests" className="hostRoster" aria-labelledby="roster-title">
        <h3 id="roster-title">Luma guest list</h3>
        {roster.status === "LoadingFirstPage" ? <p role="status">Loading guests…</p>
          : roster.results.length === 0 && roster.status === "Exhausted"
            ? <p>No current RSVPs have synced yet.</p> : null}
        {roster.results.length > 0 && <ul>
          {roster.results.map(guest => <li key={guest.id}>
            <div><strong><RosterPhoto slug={event.slug} id={guest.photoId} characterId={guest.characterId} url={guest.profilePhoto} />{guest.name}</strong><span>{guest.status.replace(/_/g, " ")}</span></div>
            {guest.status === "approved" && <small>
              {[guest.alpaca, guest.dish || "No dish added yet"].filter(Boolean).join(" · ")}
            </small>}
          </li>)}
        </ul>}
        {(roster.status === "CanLoadMore" || roster.status === "LoadingMore") && (
          <button type="button" className="textLink" disabled={roster.status === "LoadingMore"}
            onClick={() => roster.loadMore(25)}>Show more guests</button>
        )}
      </section>
      <a
        className="textLink"
        href={event.luma}
        target="_blank"
        rel="noreferrer"
      >
        Manage attendance on Luma ↗
      </a>
    </section>
  );
}
