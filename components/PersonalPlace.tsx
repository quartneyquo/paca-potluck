"use client";

import { useState, useSyncExternalStore } from "react";
import { useQuery } from "convex/react";
import Link from "next/link";
import { api } from "@/convex/_generated/api";
import { PlaceCard } from "./PlaceCard";
import RSVP from "./RSVP";
import type { EventInfo } from "@/lib/potluck";

function subscribe(callback: () => void) {
  window.addEventListener("hashchange", callback);
  return () => window.removeEventListener("hashchange", callback);
}
function readToken() {
  return new URLSearchParams(window.location.hash.slice(1)).get("seat") ?? "";
}

function GuestCard({ event, token }: { event: EventInfo; token: string }) {
  const card = useQuery(api.partifulSeats.placeCard, {
    slug: event.slug,
    token,
  });
  const [editing, setEditing] = useState(false);
  if (card === undefined) return <p role="status">Opening your place card…</p>;
  if (!card)
    return (
      <p role="alert">Ask your host for a fresh personal place-card link.</p>
    );
  if (!card.reply || editing)
    return (
      <RSVP
        event={event}
        initial={card.reply}
        personal={{ token, name: card.name }}
        close={() => setEditing(false)}
      />
    );
  return (
    <div className="formStack">
      <h2>Your place at the table</h2>
      <PlaceCard slug={event.slug} person={card.reply.person} />
      {card.reply.companion && <PlaceCard slug={event.slug} person={card.reply.companion} />}
      <p>
        {card.reply.dish ? (
          <>
            You’re bringing <strong>{card.reply.dish}</strong>.
          </>
        ) : (
          "Your place card is saved."
        )}{" "}
        Open this personal link anytime to make changes.
      </p>
      <button className="btn red" onClick={() => setEditing(true)}>
        Edit my card and dish
      </button>
      <Link className="textLink" href={"/invite/" + event.slug + "/menu"}>
        See the potluck menu →
      </Link>
    </div>
  );
}

export default function PersonalPlace({ slug }: { slug: string }) {
  const token = useSyncExternalStore(subscribe, readToken, () => "");
  const event = useQuery(api.potlucks.invite, { slug });
  return (
    <main className="wrap personalPage">
      <section className="panel formStack">
        {event === undefined ? (
          <p role="status">Opening your invitation…</p>
        ) : !event?.partiful ? (
          <p role="alert">Check your place-card link with your host.</p>
        ) : (
          <>
            <Link className="textLink" href={"/invite/" + slug}>
              ← {event.title}
            </Link>
            <GuestCard key={token} event={event} token={token} />
          </>
        )}
      </section>
    </main>
  );
}
