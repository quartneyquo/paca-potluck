"use client";

import { useState } from "react";
import { useMutation, useQuery } from "convex/react";
import { Upload, Link2 } from "lucide-react";
import { api } from "@/convex/_generated/api";
import type { Id } from "@/convex/_generated/dataModel";
import SharedLinkManager from "./SharedLinkManager";
import { type EventInfo, message, randomKey, shareOrigin } from "@/lib/potluck";
import { guestNameKey, readGoingGuests } from "@/lib/partifulRoster";

export default function PartifulGuests({ event }: { event: EventInfo }) {
  const { slug, partiful } = event;
  const roster = useQuery(api.partifulSeats.roster, { slug });
  const add = useMutation(api.partifulSeats.addGuests);
  const getLink = useMutation(api.partifulSeats.personalLink);
  const disable = useMutation(api.partifulSeats.disableLink);
  const [name, setName] = useState("");
  const [confirmCsv, setConfirmCsv] = useState("");
  const [notice, setNotice] = useState("");
  const [error, setError] = useState("");
  const [busy, setBusy] = useState(false);
  const [lastLink, setLastLink] = useState<{
    name: string;
    url: string;
  } | null>(null);

  async function work(action: () => Promise<void>) {
    setNotice("");
    setError("");
    setLastLink(null);
    setBusy(true);
    try {
      await action();
    } catch (err) {
      setError(message(err));
    } finally {
      setBusy(false);
    }
  }
  async function importFile(csv: string, confirmed = false) {
    let parsed;
    try {
      parsed = readGoingGuests(csv, confirmed);
    } catch (err) {
      setError(
        err instanceof Error ? err.message : "Check the CSV and try again.",
      );
      return;
    }
    if (parsed.needsConfirmation) {
      setConfirmCsv(csv);
      return;
    }
    const count = await add({ slug, guests: parsed.guests });
    setConfirmCsv("");
    setNotice(
      count +
        (count === 1 ? " guest added." : " guests added.") +
        (parsed.guests.length > count
          ? " Previously imported guests kept their links."
          : ""),
    );
  }
  async function copyLink(id: Id<"partifulSeats">, guestName: string) {
    const token = await getLink({ slug, seatId: id, candidate: randomKey(32) });
    const url = shareOrigin() + "/invite/" + slug + "/place#seat=" + token;
    try {
      await navigator.clipboard.writeText(url);
      setNotice("Personal link copied for " + guestName + ".");
    } catch {
      setNotice("Select and copy the personal link for " + guestName + ".");
    }
    setLastLink({ name: guestName, url });
  }
  const occurrences = new Map<string, number>();
  return (
    <section className="panel formStack" id="partiful-guests">
      <SharedLinkManager event={event} />
      <details className="guestImport">
        <summary>Individual guest links</summary>
        <div className="formStack">
          <p>
            On{" "}
            <a href={partiful} target="_blank" rel="noreferrer">
              your Partiful event
            </a>
            , open <strong>Guest List → Export CSV</strong> and choose{" "}
            <strong>Going</strong>. Import the file here, then privately share
            each guest’s link. Anyone with it can edit that guest’s card and
            dish.
          </p>
          <label className="btn upload">
            <Upload size={16} /> Import Going guests
            <input
              type="file"
              accept=".csv,text/csv"
              disabled={busy}
              aria-label="Import Going guests"
              onChange={(e) => {
                const file = e.target.files?.[0];
                e.target.value = "";
                if (!file) return;
                setConfirmCsv("");
                void work(async () => {
                  if (file.size > 2_000_000) {
                    setError("Choose a CSV under 2 MB.");
                    return;
                  }
                  await importFile(await file.text());
                });
              }}
            />
          </label>
          {confirmCsv && (
            <div className="formStack">
              <p>
                This file has no RSVP status column. Did you export only Going
                guests?
              </p>
              <div className="actions">
                <button
                  className="btn"
                  disabled={busy}
                  onClick={() => void work(() => importFile(confirmCsv, true))}
                >
                  Yes, import these guests
                </button>
                <button
                  className="textLink"
                  disabled={busy}
                  onClick={() => setConfirmCsv("")}
                >
                  Cancel import
                </button>
              </div>
            </div>
          )}
          <form
            className="guestEntry"
            onSubmit={(e) => {
              e.preventDefault();
              void work(async () => {
                const guestName = name.trim();
                const count = await add({
                  slug,
                  guests: [
                    {
                      name: guestName,
                      rosterKey: "csv/" + guestNameKey(guestName) + "/1",
                    },
                  ],
                });
                setName("");
                setNotice(
                  count
                    ? guestName + " added."
                    : guestName + " is already on this list.",
                );
              });
            }}
          >
            <label className="field">
              Or add one confirmed guest
              <input
                maxLength={60}
                value={name}
                onChange={(e) => setName(e.target.value)}
                placeholder="Guest’s name"
                required
              />
            </label>
            <button className="btn" disabled={busy || !name.trim()}>
              Add guest
            </button>
          </form>
          {roster && roster.length > 0 && (
            <ul className="guestRoster" aria-label="Confirmed Partiful guests">
              {roster.map((s) => {
                const key = guestNameKey(s.name),
                  occurrence = (occurrences.get(key) ?? 0) + 1;
                occurrences.set(key, occurrence);
                const label =
                  occurrence > 1 ? s.name + " (" + occurrence + ")" : s.name;
                return (
                  <li key={s.id}>
                    <div>
                      <strong>{label}</strong>
                      <small>
                        {s.saved ? "Place card saved" : "Awaiting place card"}
                      </small>
                    </div>
                    <div className="actions">
                      <button
                        className="subButton"
                        disabled={busy}
                        aria-label={"Copy personal link for " + label}
                        onClick={() => void work(() => copyLink(s.id, label))}
                      >
                        <Link2 size={15} /> Copy link
                      </button>
                      {s.active && (
                        <button
                          className="subButton"
                          disabled={busy}
                          aria-label={"Disable link for " + label}
                          onClick={() =>
                            void work(async () => {
                              await disable({ slug, seatId: s.id });
                              setNotice(
                                "Link disabled for " +
                                  label +
                                  ". Copy a link to issue a new one.",
                              );
                            })
                          }
                        >
                          Disable link
                        </button>
                      )}
                    </div>
                  </li>
                );
              })}
            </ul>
          )}
          {notice && <p role="status">{notice}</p>}
          {lastLink && (
            <label>
              Personal link for {lastLink.name}
              <input
                readOnly
                value={lastLink.url}
                onFocus={(e) => e.target.select()}
              />
            </label>
          )}
          {error && (
            <p role="alert" className="error">
              {error}
            </p>
          )}
        </div>
      </details>
    </section>
  );
}
