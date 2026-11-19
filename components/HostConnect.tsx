"use client";
import { useEffect, useRef, useState } from "react";
import { useAuthActions, usePasskeyAuth } from "@convex-dev/auth/react";
import { useConvexAuth, useQuery } from "convex/react";
import Link from "next/link";
import { api } from "@/convex/_generated/api";
import { brandedProvider, potluckOrigin } from "@/lib/publicHost";
import { message } from "@/lib/potluck";

export default function HostConnect() {
  const { signIn } = useAuthActions();
  const branded = typeof window !== "undefined" && window.location.origin === potluckOrigin;
  const { registerPasskey } = usePasskeyAuth(branded ? brandedProvider : "public-passkey");
  const { isAuthenticated } = useConvexAuth();
  const started = useRef(false);
  const [connected, setConnected] = useState(false);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");
  const [signInError, setSignInError] = useState(false);
  const hasPasskey = useQuery(
    api.hostAccess.hasOnlinePasskey,
    connected && isAuthenticated ? { branded } : "skip",
  );
  useEffect(() => {
    if (started.current) return;
    started.current = true;
    const key = new URLSearchParams(location.hash.slice(1)).get("key");
    history.replaceState(null, "", location.pathname);
    void (async () => {
      if (
        !key ||
        !/^[a-f0-9]{64}$/.test(key) ||
        process.env.NEXT_PUBLIC_HOST_PASSKEY_PROVIDER !== "public-passkey"
      ) {
        setError(
          "Open the local app and choose Manage online to start a fresh connection.",
        );
        setSignInError(true);
        return;
      }
      try {
        const result = await signIn("host-link", { key });
        if (!result.signingIn) throw Error("Connection expired");
        setConnected(true);
      } catch {
        setError(
          "This connection expired or was already used. Choose Manage online in the local app to try again.",
        );
        setSignInError(true);
      }
    })();
  }, [signIn]);
  return (
    <main className="wrap personalPage">
      <section className="panel formStack">
        {signInError ? (
          <h1>Start a fresh connection</h1>
        ) : hasPasskey === undefined ? (
          <p role="status">Connecting your host account…</p>
        ) : (
          <>
            <h1>Your host account is connected</h1>
            {!hasPasskey && (
              <>
                <p>
                  Save a passkey for this web address so you can sign in here
                  again and manage your gatherings.
                </p>
                <button
                  className="btn red"
                  disabled={busy}
                  onClick={async () => {
                    setBusy(true);
                    setError("");
                    try {
                      await registerPasskey();
                    } catch (err) {
                      setError(message(err));
                    } finally {
                      setBusy(false);
                    }
                  }}
                >
                  {busy
                    ? "Waiting for your passkey…"
                    : "Save a passkey for this site"}
                </button>
              </>
            )}
            {hasPasskey && <p>Your passkey is ready for this site.</p>}
            <Link className="textLink" href="/">
              Open my gatherings →
            </Link>
          </>
        )}
        {error && (
          <p className="error" role="alert">
            {error}
          </p>
        )}
        {signInError && (
          <a className="textLink" href="http://localhost:59687/host">
            Open the local host app
          </a>
        )}
      </section>
    </main>
  );
}
