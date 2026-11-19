"use client";
import { useState } from "react";
import { Copy, Share2 } from "lucide-react";
export default function CopyButton({
  value,
  label,
  share = false,
}: {
  value: string;
  label: string;
  share?: boolean;
}) {
  const [result, setResult] = useState<{
    value: string;
    status: string;
    manual: boolean;
  } | null>(null);
  const current = result?.value === value ? result : null;
  return (
    <div className="copyBox">
      <button
        type="button"
        className={share ? "btn" : "subButton"}
        onClick={async () => {
          try {
            await navigator.clipboard.writeText(value);
            setResult({ value, status: "Copied!", manual: false });
          } catch {
            setResult({
              value,
              status: "Select and copy the text below.",
              manual: true,
            });
          }
        }}
      >
        {share ? <Share2 size={15} /> : <Copy size={14} />} {label}
      </button>
      {current && <small role="status">{current.status}</small>}
      {current?.manual && (
        <input
          aria-label={label}
          readOnly
          value={value}
          onFocus={(e) => e.target.select()}
          autoFocus
        />
      )}
    </div>
  );
}
