"use client";
import { useEffect, useState } from "react";
import { useQuery } from "convex/react";
import { api } from "@/convex/_generated/api";
import { dateLabel, shareOrigin } from "@/lib/potluck";
import CopyButton from "./CopyButton";
import {
  CalendarDays,
  MapPin,
  ArrowUpRight,
  PenLine,
  ArrowLeft,
} from "lucide-react";
import { PlaceCard } from "./PlaceCard";
import EventEditor from "./EventEditor";
import GuestSeat from "./GuestSeat";
import PartifulGuests from "./PartifulGuests";
import PotluckMenu from "./PotluckMenu";
import Link from "next/link";
import { useLumaKey } from "@/lib/useLumaKey";
import LumaManager from "./LumaManager";
export default function Invite({
  slug,
  menuOnly = false,
}: {
  slug: string;
  menuOnly?: boolean;
}) {
  const key = useLumaKey(slug);
  const event = useQuery(api.potlucks.invite, {
      slug,
      lumaKey: key || undefined,
    }),
    table = useQuery(api.potlucks.table, { slug, lumaKey: key || undefined });
  const [url, setUrl] = useState(""),
    [editing, setEdit] = useState(false),
    [coverRetry, setRetry] = useState(false);
  useEffect(() => {
    setUrl(shareOrigin() + "/invite/" + slug);
    setRetry(new URLSearchParams(location.search).has("cover"));
  }, [slug]);
  if (event === undefined)
    return <main className="wrap status">Opening the invitation…</main>;
  if (!event)
    return (
      <main className="wrap panel">
        <h1>Invitation unavailable</h1>
        <p>Check the link with your host.</p>
      </main>
    );
  if (editing && event.isHost)
    return (
      <EventEditor
        event={event}
        done={() => {
          setEdit(false);
          setRetry(false);
        }}
      />
    );
  if (menuOnly && event.luma && !event.lumaVerified)
    return (
      <main className="wrap personalPage">
        <GuestSeat event={event} />
      </main>
    );
  if (menuOnly)
    return (
      <main className="menuPage wrap">
        <nav className="menuNav">
          <Link className="textLink" href={"/invite/" + slug}>
            <ArrowLeft size={15} />
            Back to invitation
          </Link>
          {url && <CopyButton value={url + "/menu"} label="Copy menu link" />}
        </nav>
        <PotluckMenu event={event} table={table} full />
      </main>
    );
  const destination = encodeURIComponent(event.address);
  return (
    <main className="wrap invitePage">
      <div className="inviteTools">
        <span className="eyebrow">
          {event.luma
            ? "LUMA POTLUCK TABLE"
            : event.partiful
              ? "PARTIFUL POTLUCK TABLE"
              : "PACA POTLUCK INVITATION"}
        </span>
        <div className="actions">
          {event.isHost && event.luma && <a className="btn" href="#luma-guests">View Luma guests</a>}
          {url && <CopyButton value={url} label="Copy invite link" share />}
          {event.isHost && !event.luma && (
            <button className="btn" onClick={() => setEdit(true)}>
              <PenLine size={15} />
              Edit event
            </button>
          )}
        </div>
      </div>
      {coverRetry && (
        <p className="error" role="status">
          Your invitation is ready. Open Edit event to upload the cover again.
        </p>
      )}
      <div className="inviteGrid">
        <article className="inviteCard">
          <img
            className="inviteCover"
            referrerPolicy="no-referrer"
            src={
              event.coverUrl ||
              event.linkedCover ||
              "/art/" + event.theme + ".webp"
            }
            alt="Event cover"
          />
          <div className="inviteBody">
            <span className="eyebrow">YOU’RE INVITED</span>
            <h1>{event.title}</h1>
            {event.hostName && (
              <p className="byline">Hosted by {event.hostName}</p>
            )}
            <div className="detail">
              <CalendarDays />
              <div>
                <b>When</b>
                <p>
                  {event.when
                    ? dateLabel(event.when)
                    : "See the Partiful invitation"}
                </p>
              </div>
            </div>
            {event.address && (
              <div className="detail">
                <MapPin />
                <div>
                  <b>Where</b>
                  <p className="address">{event.address}</p>
                  <div className="mapRow">
                    <a
                      href={
                        "https://www.google.com/maps/dir/?api=1&dir_action=navigate&destination=" +
                        destination
                      }
                      target="_blank"
                      rel="noreferrer"
                    >
                      Google Maps <ArrowUpRight size={13} />
                    </a>
                    <a
                      href={
                        "https://maps.apple.com/directions?destination=" +
                        destination
                      }
                      target="_blank"
                      rel="noreferrer"
                    >
                      Apple Maps <ArrowUpRight size={13} />
                    </a>
                  </div>
                  <CopyButton value={event.address} label="Copy address" />
                </div>
              </div>
            )}
            {event.description && (
              <p className="description">{event.description}</p>
            )}
            {event.luma && (
              <a
                className="btn red"
                href={event.luma}
                target="_blank"
                rel="noreferrer"
              >
                View RSVP on Luma <ArrowUpRight size={15} />
              </a>
            )}
            {event.luma && !event.lumaVerified && (
              <p className="sharedHint">
                Verify your approved RSVP to see the location and potluck menu.
              </p>
            )}
            {event.partiful && (
              <a
                className="btn red"
                href={event.partiful}
                target="_blank"
                rel="noreferrer"
              >
                RSVP on Partiful <ArrowUpRight size={15} />
              </a>
            )}
          </div>
        </article>
        <div className="inviteSide">
          {event.isHost && event.partiful && <PartifulGuests event={event} />}
          {event.isHost && event.luma && <LumaManager event={event} />}
          <GuestSeat key={slug} event={event} />
          {(!event.luma || event.lumaVerified) && (
            <PotluckMenu event={event} table={table} />
          )}
          {!!table?.length && (
            <section className="panel formStack">
              <h2>At the table</h2>
              <div className="cardsList">
                {table.map((r) =>
                  r.going ? (
                    <div className="cardPair" key={r.id}>
                      <PlaceCard slug={event.slug} person={r.person} />
                      {r.companion && <PlaceCard slug={event.slug} person={r.companion} />}
                    </div>
                  ) : (
                    <p key={r.id}>{r.person.name} sent regrets.</p>
                  ),
                )}
              </div>
            </section>
          )}
        </div>
      </div>
    </main>
  );
}
