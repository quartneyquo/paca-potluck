"use client";

import { useEffect, useId, useRef, useState } from "react";
import { Camera, Download, X } from "lucide-react";
import type { EventInfo, Person, Reply } from "@/lib/potluck";
import { dishArt, foodMark } from "@/lib/dishArt";
import { useCharacterPortrait, useGuestPhoto } from "@/lib/guestPhoto";
import { saveTablePicture } from "@/lib/saveTablePicture";
import { sampleSlug } from "@/lib/sampleMenu";
import { Customize } from "./PlaceCard";

type Seat = {
  key: string;
  person: Person;
  dish: string;
  category: Reply["category"];
};
type Row = Omit<Seat, "key"> & {
  id: string;
  companion: Person | null;
  going: boolean;
};
const fictional = new Map([
  ["Maya", "maya"],
  ["Leo", "leo"],
  ["Courtney", "courtney"],
  ["Sam", "sam"],
]);
const serif = "Georgia, 'Times New Roman', serif";
const sans = "Arial, Helvetica, sans-serif";

function nameLabel(name: string) {
  const letters = Array.from(name);
  return letters.length > 19 ? letters.slice(0, 18).join("") + "…" : name;
}
function foodLines(name: string) {
  const lines: string[] = [];
  for (const word of name.trim().split(/\s+/)) {
    const last = lines.length - 1;
    if (last >= 0 && lines[last].length + word.length < 23)
      lines[last] += " " + word;
    else lines.push(word);
  }
  return lines
    .slice(0, 2)
    .map((s, i) =>
      s.length > 22 || (i === 1 && lines.length > 2) ? s.slice(0, 21) + "…" : s,
    );
}
function PlaceAtTable({
  seat,
  slug,
  x,
  y,
  index,
  preview,
  mask,
}: {
  seat: Seat;
  slug: string;
  x: number;
  y: number;
  index: number;
  preview?: string | null;
  mask: string;
}) {
  const photo = useGuestPhoto(slug, seat.person.photoId);
  const character = useCharacterPortrait(slug, seat.person.characterId);
  const sample =
    slug === sampleSlug ? fictional.get(seat.person.name) : undefined;
  const alpaca = "/art/table/" + seat.person.avatar.toLowerCase() + ".webp";
  const portrait =
    preview === null
      ? alpaca
      : preview ||
        character?.url || photo ||
        (sample ? "/art/table/" + sample + ".webp" : alpaca);
  const art = dishArt(seat.dish);
  const angle = [-5, 3, -2, 5][index % 4];
  return (
    <g
      transform={`translate(${x} ${y})`}
      data-photo-loading={
        seat.person.photoId && photo === undefined && !preview
          ? true
          : undefined
      }
    >
      <g transform={`rotate(${angle} 0 80)`}>
        <rect
          x="-78"
          y="4"
          width="158"
          height="171"
          rx="3"
          fill="#17281f"
          opacity=".32"
        />
        <rect x="-79" y="0" width="158" height="171" rx="3" fill="#fff9e9" />
        <image
          href={portrait}
          x="-72"
          y="7"
          width="144"
          height="131"
          preserveAspectRatio="xMidYMid slice"
        />
        {portrait !== alpaca && !seat.person.character && (
          <g>
            <title>
              {seat.person.avatar}, {seat.person.name}’s alpaca
            </title>
            <defs>
              <clipPath id={mask + "seal" + index}>
                <circle cx="68" cy="132" r="15" />
              </clipPath>
            </defs>
            <circle
              cx="68"
              cy="132"
              r="18.5"
              fill="#fffae9"
              stroke="#e6d4ab"
              strokeWidth="1"
            />
            <image
              href={alpaca}
              x="53"
              y="117"
              width="30"
              height="30"
              clipPath={`url(#${mask}seal${index})`}
            />
          </g>
        )}
        <g transform="rotate(-4)">
          <path
            d="M-22 -7 L25 -7 L22 9 L-24 8 Z"
            fill={seat.person.color}
            opacity=".91"
          />
        </g>
        <text
          y="159"
          textAnchor="middle"
          fill="#4f352f"
          fontFamily={serif}
          fontSize={seat.person.name.length > 13 ? 14 : 19}
          fontStyle="italic"
        >
          {nameLabel(seat.person.name)}
        </text>
      </g>
      {seat.dish && (
        <>
          {art ? (
            <image
              href={art}
              x="-67"
              y="172"
              width="134"
              height="92"
              preserveAspectRatio="xMidYMid meet"
              mask={`url(#${mask})`}
            />
          ) : (
            <>
              <ellipse
                cx="0"
                cy="227"
                rx="49"
                ry="13"
                fill="#efdbb6"
                stroke="#b09d72"
                strokeWidth="1.4"
              />
              <text x="0" y="238" textAnchor="middle" fontSize="57">
                {foodMark(seat.dish, seat.category)}
              </text>
            </>
          )}
          <text
            textAnchor="middle"
            fontSize="14"
            fontWeight="bold"
            fontFamily={sans}
            fill="#48382a"
          >
            {foodLines(seat.dish).map((line, i) => (
              <tspan key={i} x="0" y={280 + i * 17}>
                {line}
              </tspan>
            ))}
          </text>
        </>
      )}
      {!seat.dish && (
        <>
          <ellipse
            cy="224"
            rx="40"
            ry="12"
            fill="#f6edcf"
            stroke="#a9a78b"
            strokeWidth="2"
          />
          <ellipse cy="224" rx="29" ry="7" fill="none" stroke="#ccc2a1" />
        </>
      )}
    </g>
  );
}

export function TablePortrait({
  event,
  table,
}: {
  event: EventInfo;
  table: Row[];
}) {
  const figure = useRef<HTMLElement>(null),
    svg = useRef<SVGSVGElement>(null);
  const id = "table" + useId().replace(/[^A-Za-z0-9_-]/g, "");
  const [narrow, setNarrow] = useState(false);
  const [saving, setSaving] = useState(false),
    [error, setError] = useState("");
  const [tryPhoto, setTryPhoto] = useState(false),
    [preview, setPreview] = useState<string | null>();
  const [samplePerson, setSamplePerson] = useState<Person>();
  const sampleSeat =
    event.slug === sampleSlug
      ? table.find((r) => r.going && r.person.name === "Courtney")
      : undefined;
  const picker = useRef<HTMLDivElement>(null);
  const hasSampleSeat = !!sampleSeat;
  useEffect(() => {
    if (!hasSampleSeat) return;
    function followLink() {
      if (window.location.hash === "#guest-picker") {
        setTryPhoto(true);
        requestAnimationFrame(() =>
          picker.current?.scrollIntoView({ block: "start" }),
        );
      }
    }
    followLink();
    window.addEventListener("hashchange", followLink);
    return () => window.removeEventListener("hashchange", followLink);
  }, [hasSampleSeat]);
  useEffect(() => {
    if (!figure.current) return;
    const observer = new ResizeObserver(([entry]) =>
      setNarrow(entry.contentRect.width < 510),
    );
    observer.observe(figure.current);
    return () => observer.disconnect();
  }, []);
  const seats: Seat[] = table
    .filter((r) => r.going)
    .flatMap((r) => [
      { key: r.id, person: r.person, dish: r.dish, category: r.category },
      ...(r.companion
        ? [
            {
              key: r.id + "-plus",
              person: r.companion,
              dish: "",
              category: r.category,
            },
          ]
        : []),
    ]);
  if (!seats.length) return null;
  const maxCols = seats.length > 32 ? 8 : narrow ? 2 : 4;
  const cols = Math.min(maxCols, seats.length);
  const width = Math.max(468, cols * 201 + 42);
  const rows = Math.ceil(seats.length / cols),
    header = 126,
    step = 321,
    height = header + rows * step + 22;
  const winter = event.theme === "winter";
  const title = event.title.replace(/\s*\(sample\)\s*$/i, "");
  const date = event.when ? new Date(event.when + "Z") : null;
  const dateText =
    date && Number.isFinite(+date)
      ? date
          .toLocaleDateString("en-US", {
            month: "short",
            day: "numeric",
            timeZone: "UTC",
          })
          .toUpperCase()
      : "";
  return (
    <figure className="tablePortrait" ref={figure}>
      <svg
        ref={svg}
        viewBox={`0 0 ${width} ${height}`}
        role="img"
        aria-label={`Group picture for ${title}. ${seats.map((s) => s.person.name + (s.dish ? " with " + s.dish : "")).join("; ")}.`}
        xmlns="http://www.w3.org/2000/svg"
      >
        <defs>
          <linearGradient
            id={id + "wall"}
            x2="1"
            y2="1"
            gradientUnits="objectBoundingBox"
          >
            <stop stopColor={winter ? "#153e36" : "#633c33"} />
            <stop offset="1" stopColor={winter ? "#3d6250" : "#a36141"} />
          </linearGradient>
          <pattern
            id={id + "cloth"}
            patternUnits="userSpaceOnUse"
            width="24"
            height="24"
            patternTransform="rotate(-4)"
          >
            <rect width="24" height="24" fill="#fff1d4" />
            <rect width="8" height="24" fill="#d69974" opacity=".16" />
            <rect width="24" height="8" fill="#ca9069" opacity=".16" />
          </pattern>
          <radialGradient id={id + "fade"}>
            <stop offset=".72" stopColor="white" />
            <stop offset="1" stopColor="white" stopOpacity="0" />
          </radialGradient>
          <mask id={id + "cut"} maskContentUnits="objectBoundingBox">
            <rect width="1" height="1" fill={`url(#${id}fade)`} />
          </mask>
        </defs>
        <rect width={width} height={height} fill={`url(#${id}wall)`} />
        <path
          d={`M0 25 Q ${width * 0.5} 56 ${width} 11`}
          fill="none"
          stroke="#c9ac6b"
          strokeWidth="1.3"
        />
        {Array.from({ length: Math.round(width / 58) }, (_, i) => {
          const t = (i + 0.5) / Math.round(width / 58),
            x = t * width,
            y = (1 - t) ** 2 * 25 + 2 * t * (1 - t) * 56 + t * t * 11;
          return (
            <g key={i}>
              <path d={`M${x} ${y}v8`} stroke="#9d9168" />
              <circle cx={x} cy={y + 10} r="6" fill="#edc779" opacity=".16" />
              <circle cx={x} cy={y + 10} r="3" fill="#ffe7a2" />
            </g>
          );
        })}
        <rect x="20" y="14" width="125" height="22" rx="11" fill="#fbebc9" />
        <text
          x="82"
          y="29"
          textAnchor="middle"
          fontFamily={sans}
          fill="#3c493a"
          fontWeight="bold"
          fontSize="10"
          letterSpacing="2"
        >
          PACA POTLUCK
        </text>
        {dateText && (
          <text
            x={width - 24}
            y="39"
            textAnchor="end"
            fontFamily={sans}
            fill="#fce6b4"
            fontSize="12"
            letterSpacing="2"
          >
            {dateText}
          </text>
        )}
        <text
          x={width / 2}
          y="90"
          textAnchor="middle"
          fill="#fff7df"
          fontFamily={serif}
          fontSize="48"
          fontStyle="italic"
        >
          At our table
        </text>
        <text
          x={width / 2}
          y="111"
          textAnchor="middle"
          fill="#f6e4c2"
          fontFamily={sans}
          fontSize={title.length > 55 ? 11 : 14}
        >
          {title.length > 70 ? title.slice(0, 69) + "…" : title}
        </text>
        {Array.from({ length: rows }, (_, row) => {
          const group = seats.slice(row * cols, (row + 1) * cols);
          const y = header + row * step;
          const spacing = (width - 30) / Math.max(cols, 2);
          return (
            <g key={row}>
              <rect
                x="0"
                y={y + 149}
                width={width}
                height={step - 149 + (row === rows - 1 ? 22 : 0)}
                fill={`url(#${id}cloth)`}
              />
              <path
                d={`M0 ${y + 150}H${width}`}
                stroke="#dfbc86"
                strokeWidth="5"
              />
              {group.map((seat, i) => (
                <PlaceAtTable
                  key={seat.key}
                  slug={event.slug}
                  seat={
                    sampleSeat?.id === seat.key && samplePerson
                      ? { ...seat, person: samplePerson }
                      : seat
                  }
                  x={width / 2 + (i - (group.length - 1) / 2) * spacing}
                  y={y + 5}
                  index={i + row * cols}
                  mask={id + "cut"}
                  preview={
                    sampleSeat?.id === seat.key
                      ? preview === undefined &&
                        (tryPhoto || samplePerson) &&
                        !sampleSeat.person.photoId
                        ? null
                        : preview
                      : undefined
                  }
                />
              ))}
            </g>
          );
        })}
        <path
          d={`M18 ${height - 13}H${width - 18}`}
          stroke="#ae8365"
          strokeDasharray="3 6"
        />
      </svg>
      <figcaption>
        <span>
          {event.slug === sampleSlug
            ? "Fictional sample portraits"
            : seats.length + " at the table"}
        </span>
        <div>
          {sampleSeat && (
            <button
              className="textLink"
              type="button"
              aria-expanded={tryPhoto}
              aria-controls="guest-picker"
              onClick={() => setTryPhoto(!tryPhoto)}
            >
              {tryPhoto ? <X size={15} /> : <Camera size={15} />}
              {tryPhoto ? "Close picker" : "Try the guest picker"}
            </button>
          )}
          <button
            className="textLink"
            type="button"
            disabled={saving}
            onClick={async () => {
              if (!svg.current) return;
              setSaving(true);
              setError("");
              try {
                await saveTablePicture(svg.current, title);
              } catch (err) {
                setError(
                  err instanceof Error
                    ? err.message
                    : "Couldn’t save the group picture.",
                );
              } finally {
                setSaving(false);
              }
            }}
          >
            <Download size={15} />
            {saving ? "Saving…" : "Save picture"}
          </button>
        </div>
      </figcaption>
      {sampleSeat && (
        <div id="guest-picker" ref={picker} hidden={!tryPhoto}>
          {tryPhoto && (
            <Customize
              value={samplePerson ?? sampleSeat.person}
              change={setSamplePerson}
              label="Pick your alpaca"
              slug={event.slug}
              preview={preview}
              onPhotoChange={setPreview}
              photoHint="Try your photo and alpaca on Courtney’s sample card. Only you see this preview."
            />
          )}
        </div>
      )}
      {error && <p role="alert">{error}</p>}
    </figure>
  );
}
