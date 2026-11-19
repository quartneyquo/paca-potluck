"use client";
import { useAction, useMutation, useQuery } from "convex/react";
import { useEffect, useState } from "react";
import Link from "next/link";
import { api } from "@/convex/_generated/api";
import { EventInfo, message, randomKey, shareOrigin } from "@/lib/potluck";
import { rememberLumaKey, useLumaKey } from "@/lib/useLumaKey";
import RSVP from "./RSVP";
import { PlaceCard } from "./PlaceCard";
import CopyButton from "./CopyButton";

export default function LumaPlace({ event }: { event: EventInfo }) {
  const key = useLumaKey(event.slug);
  const own = useQuery(
    api.lumaData.myCard,
    key ? { slug: event.slug, key } : "skip",
  );
  const request = useAction(api.luma.requestCode),
    verify = useMutation(api.lumaData.verifyCode);
  const [email, setEmail] = useState(""),
    [code, setCode] = useState(""),
    [requestKey, setRequestKey] = useState("");
  const [sent, setSent] = useState(false),
    [busy, setBusy] = useState(false),
    [error, setError] = useState(""),
    [editing, setEditing] = useState(false);
  useEffect(() => {
    if (key && own) rememberLumaKey(event.slug, key);
  }, [event.slug, key, own]);
  if (event.lumaCanceled)
    return (
      <div className="formStack">
        <h2>This gathering was canceled</h2>
        <p>Check Luma for the latest from your host.</p>
      </div>
    );
  if (key && own === undefined)
    return <p role="status">Finding your Luma place card…</p>;
  if (own) {
    if (!own.reply || editing)
      return (
        <RSVP
          event={{ ...event, plus: own.plus }}
          luma={{ key, name: own.name, profilePhoto: own.profilePhoto }}
          initial={own.reply}
          close={() => setEditing(false)}
        />
      );
    return (
      <div className="formStack">
        <span className="eyebrow">LUMA RSVP VERIFIED</span>
        <h2>Your place at the table</h2>
        <PlaceCard slug={event.slug} person={own.reply.person} />
        {own.reply.companion && <PlaceCard slug={event.slug} person={own.reply.companion} />}
        <p role="status">
          {own.reply.dish ? (
            <>
              You’re bringing <strong>{own.reply.dish}</strong>.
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
            Save this private link to edit from another device. Anyone with it
            can edit your card.
          </p>
          <CopyButton
            label="Copy my private edit link"
            value={
              shareOrigin() + "/invite/" + event.slug + "/join#edit=" + key
            }
          />
        </div>
        <Link className="textLink" href={"/invite/" + event.slug + "/menu"}>
          See the potluck menu →
        </Link>
        <button
          className="textLink"
          onClick={() => rememberLumaKey(event.slug, "")}
        >
          Use another RSVP email
        </button>
      </div>
    );
  }
  return (
    <form
      className="formStack"
      onSubmit={async (e) => {
        e.preventDefault();
        setBusy(true);
        setError("");
        try {
          if (!sent) {
            const next = randomKey(32);
            await request({ slug: event.slug, email, requestKey: next });
            setRequestKey(next);
            setSent(true);
          } else {
            const next = randomKey(32);
            const ok = await verify({
              slug: event.slug,
              email,
              code,
              requestKey,
              key: next,
            });
            if (!ok) {
              setError(
                "That code didn’t work. Check it or request a new one. Your Luma RSVP must be approved.",
              );
            } else rememberLumaKey(event.slug, next);
          }
        } catch (e) {
          setError(message(e));
        } finally {
          setBusy(false);
        }
      }}
    >
      <span className="eyebrow">ALREADY RSVP’D ON LUMA?</span>
      <h2>
        {sent ? "Verify your RSVP to make your character." : "Your RSVP. Your character."}
      </h2>
      <p>
        Use the email on your approved Luma RSVP. No password or new account.
      </p>
      <label>
        RSVP email
        <input
          required
          type="email"
          autoComplete="email"
          value={email}
          disabled={sent}
          maxLength={254}
          onChange={(e) => setEmail(e.target.value)}
        />
      </label>
      {sent && (
        <>
          <p role="status">
            If this email has an approved RSVP, we’ll send a six-digit code. It
            expires in 10 minutes. Check your spam folder too.
          </p>
          <label>
            Email code
            <input
              required
              inputMode="numeric"
              autoComplete="one-time-code"
              pattern="[0-9]{6}"
              maxLength={6}
              value={code}
              onChange={(e) => setCode(e.target.value)}
            />
          </label>
        </>
      )}
      <button className="btn red" disabled={busy}>
        {busy
          ? "One moment…"
          : sent
            ? "Verify & create my character"
            : "Send my code"}
      </button>
      {sent && (
        <button
          type="button"
          className="textLink"
          onClick={() => {
            setSent(false);
            setCode("");
            setError("");
          }}
        >
          Change email or request a new code
        </button>
      )}
      {error && (
        <p className="error" role="alert">
          {error}
        </p>
      )}
      <a
        className="textLink"
        href={event.luma}
        target="_blank"
        rel="noreferrer"
      >
        Check my RSVP on Luma ↗
      </a>
    </form>
  );
}
