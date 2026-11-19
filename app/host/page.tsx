"use client";
import { useAction, useConvexAuth, useQuery } from "convex/react";
import Link from "next/link";
import { brandedProvider, potluckOrigin } from "@/lib/publicHost";
import { useRouter } from "next/navigation";
import { api } from "@/convex/_generated/api";
import PartifulGuests from "@/components/PartifulGuests";
import { usePasskeyAuth } from "@convex-dev/auth/react";
import { useEffect, useState } from "react";
import { Fingerprint } from "lucide-react";
import EventEditor from "@/components/EventEditor";
import LumaHost from "@/components/LumaHost";
import { InviteDraft, message } from "@/lib/potluck";
export default function Host() {
  const { isAuthenticated, isLoading } = useConvexAuth();
  const configured = usePasskeyAuth(
      process.env.NEXT_PUBLIC_HOST_PASSKEY_PROVIDER || "passkey",
    );
  const branded = usePasskeyAuth(brandedProvider);
  const legacy = usePasskeyAuth("public-passkey");
  const selectProvider = useAction(api.hostAccess.selectPublicProvider);
  const router = useRouter();
  const [returning, setReturning] = useState(false);
  const [lumaMode, setLumaMode] = useState(false);
  const [email, setEmail] = useState(""),
    [busy, setBusy] = useState(false),
    [err, setErr] = useState(""),
    [guestListSlug, setGuestListSlug] = useState(""),
    [draft, setDraft] = useState<InviteDraft | null>(null);
  useEffect(() => {
    setReturning(
      new URLSearchParams(location.search).get("intent") === "signin",
    );
    setLumaMode(new URLSearchParams(location.search).get("mode") === "luma");
    const managed = new URLSearchParams(location.search).get("guests") ?? "";
    if (/^[a-f0-9]{32}$/.test(managed)) setGuestListSlug(managed);
    const values = new URLSearchParams(location.hash.slice(1));
    const id = values.get("partiful") || "";
    const link = /^[a-zA-Z0-9_-]+$/.test(id)
      ? "https://partiful.com/e/" + id
      : "";
    setDraft({
      link,
      linked:
        Boolean(link) ||
        new URLSearchParams(location.search).get("mode") === "partiful",
      title: link ? (values.get("title") || "").slice(0, 90) : "",
      when: link ? (values.get("when") || "").slice(0, 16) : "",
    });
  }, []);
  useEffect(() => {
    if (returning && isAuthenticated) router.replace("/");
  }, [returning, isAuthenticated, router]);
  const managed = useQuery(
    api.potlucks.invite,
    isAuthenticated && guestListSlug ? { slug: guestListSlug } : "skip",
  );
  if (
    isLoading ||
    !draft ||
    (returning && isAuthenticated) ||
    (isAuthenticated && guestListSlug && managed === undefined)
  )
    return <main className="wrap status">Opening your table…</main>;
  if (isAuthenticated && guestListSlug)
    return (
      <main className="wrap personalPage formStack">
        {managed?.partiful && managed.isHost ? (
          <>
            <Link className="textLink" href={"/invite/" + guestListSlug}>
              ← {managed.title}
            </Link>
            <PartifulGuests event={managed} />
          </>
        ) : (
          <section className="panel formStack">
            <h1>Host access required</h1>
            <p>
              Open this event with the Paca host account that created its table.
            </p>
            <Link className="textLink" href="/">
              My gatherings
            </Link>
          </section>
        )}
      </main>
    );
  if (isAuthenticated)
    return lumaMode ? <LumaHost /> : <EventEditor draft={draft} />;
  return (
    <main className="wrap authLayout">
      <div className="authArt">
        <img
          src="/art/winter.webp"
          alt="Alpacas gathered under holiday lights"
        />
      </div>
      <form
        className="authBox"
        onSubmit={async (e) => {
          e.preventDefault();
          setErr("");
          setBusy(true);
          try {
            const identifier = { email: email.trim().toLowerCase() };
            let provider = configured;
            if (location.origin === potluckOrigin) {
              const savedProvider = await selectProvider(identifier);
              provider = savedProvider === brandedProvider ? branded : legacy;
            }
            if (returning) await provider.signInWithPasskey(identifier);
            else await provider.signInOrRegisterWithPasskey(identifier);
          } catch (ex) {
            setErr(message(ex));
          } finally {
            setBusy(false);
          }
        }}
      >
        <span className="eyebrow">HOST ACCOUNT</span>
        <h1>
          {returning ? (
            "Host sign in"
          ) : guestListSlug ? (
            <>
              Your Partiful
              <br />
              <em>guest links.</em>
            </>
          ) : (
            <>
              Make yourself
              <br />
              <em>at home.</em>
            </>
          )}
        </h1>
        <p>
          {returning
            ? "Use your host email and saved passkey to open your gatherings."
            : guestListSlug
              ? "Sign in with the host passkey for this potluck to manage the shared potluck link and guest place cards."
              : "Use a passkey to create and manage invitations. Guests can join from their invite link."}
        </p>
        <label>
          Email address
          <input
            required
            type="email"
            autoComplete="username webauthn"
            value={email}
            onChange={(e) => setEmail(e.target.value)}
          />
        </label>
        {!returning &&
          process.env.NEXT_PUBLIC_HOST_PASSKEY_PROVIDER ===
            "public-passkey" && (
            <p className="sharedHint">
              Already hosting from the local app? Sign in there and choose{" "}
              <strong>Manage online</strong> to connect your existing
              gatherings.
            </p>
          )}
        <button className="btn red" disabled={busy}>
          <Fingerprint size={18} />
          {busy
            ? "Waiting for your passkey…"
            : returning
              ? "Sign in with your passkey"
              : "Continue with a passkey"}
        </button>
        {returning && (
          <a className="textLink" href="/host">
            New host? Create a potluck
          </a>
        )}
        {err && (
          <div className="error" role="alert">
            {err}
          </div>
        )}
      </form>
    </main>
  );
}
