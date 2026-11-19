"use client";
import { useId, useRef, useState, type ReactNode } from "react";
import { Camera, X } from "lucide-react";
import { cropPortrait } from "@/lib/guestPhoto";

export function GuestPhotoInput({
  hasPhoto,
  onChange,
  onBusy,
  label = "Your photo",
  hint = "An optional photo for your place card and the group picture guests can save.",
  children,
}: {
  hasPhoto: boolean;
  onChange: (photo: string | null) => void;
  onBusy?: (busy: boolean) => void;
  label?: string;
  hint?: string;
  children: ReactNode;
}) {
  const hintId = useId();
  const input = useRef<HTMLInputElement>(null);
  const [error, setError] = useState("");
  const [busy, setBusy] = useState(false);
  return (
    <div className="guestPhotoField">
      <div className="guestPhotoSummary">
        {children}
        <div className="guestPhotoActions">
          <input
            ref={input}
            type="file"
            aria-label={label}
            accept="image/jpeg,image/png,image/webp"
            hidden
            onChange={async (e) => {
              const file = e.currentTarget.files?.[0];
              e.currentTarget.value = "";
              if (!file) return;
              setError("");
              setBusy(true);
              onBusy?.(true);
              try {
                onChange(await cropPortrait(file));
              } catch (err) {
                setError(
                  err instanceof Error ? err.message : "Try another photo.",
                );
              } finally {
                setBusy(false);
                onBusy?.(false);
              }
            }}
          />
          <button
            className="btn"
            type="button"
            disabled={busy}
            aria-describedby={hintId}
            onClick={() => input.current?.click()}
          >
            <Camera size={16} />
            {busy
              ? "Preparing photo…"
              : hasPhoto
                ? "Change photo"
                : "Upload photo"}
          </button>
          {hasPhoto && (
            <button
              type="button"
              className="textLink"
              disabled={busy}
              onClick={() => {
                onChange(null);
                setError("");
              }}
            >
              <X size={15} />
              Remove photo
            </button>
          )}
        </div>
      </div>
      <p id={hintId}>{hint}</p>
      {error && <p role="alert">{error}</p>}
    </div>
  );
}
