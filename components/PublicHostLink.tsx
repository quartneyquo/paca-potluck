"use client";
import { useState, useSyncExternalStore } from "react";
import { useMutation } from "convex/react";
import { api } from "@/convex/_generated/api";
import { message, randomKey, shareOrigin } from "@/lib/potluck";

export default function PublicHostLink() {
  const origin = useSyncExternalStore(
    () => () => {},
    () => location.origin,
    () => "",
  );
  const create = useMutation(api.hostAccess.createLink);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");
  const published = origin && process.env.NEXT_PUBLIC_SITE_URL && shareOrigin();
  if (!origin || !published || published === origin) return null;
  return (
    <div>
      <button
        className="textLink"
        disabled={busy}
        onClick={async () => {
          setBusy(true);
          setError("");
          try {
            const key = randomKey(32);
            await create({ key });
            location.assign(published + "/host/connect#key=" + key);
          } catch (err) {
            setError(message(err));
            setBusy(false);
          }
        }}
      >
        {busy ? "Connecting…" : "Manage online"}
      </button>
      {error && (
        <small className="error" role="alert">
          {error}
        </small>
      )}
    </div>
  );
}
