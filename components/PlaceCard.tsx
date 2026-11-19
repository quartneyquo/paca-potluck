"use client";
import { useState } from "react";
import { GuestPhotoInput } from "./GuestPhotoInput";
import { useCharacterPortrait, useGuestPhoto } from "@/lib/guestPhoto";
import { alpacas, colors, ink, Person } from "@/lib/potluck";
export function Portrait({ avatar }: { avatar: Person["avatar"] }) {
  const i = alpacas.indexOf(avatar);
  return (
    <span
      aria-hidden="true"
      className="portrait"
      style={{
        backgroundPosition: (i % 3) * 50 + "% " + (i < 3 ? 0 : 100) + "%",
      }}
    />
  );
}
export function PlaceCard({
  person,
  slug,
  preview,
}: {
  person: Person;
  slug: string;
  preview?: string | null;
}) {
  const stored = useGuestPhoto(slug, person.photoId);
  const [failed, setFailed] = useState<string>();
  const character = useCharacterPortrait(slug, person.character ? person.characterId : undefined);
  const photo = person.character ? character?.url : preview === undefined ? stored : preview;
  const progress = character && {
    submitting: "Sending your character to GMI…", queued: "Portrait queued", processing: "Drawing your character…",
    failed: "Portrait unavailable. Edit your description to try again.", unfunded: "Portrait generation is unavailable for this event.", ready: "",
  }[character.state];
  return (
    <div
      className="placeCard"
      style={{ backgroundColor: person.color, color: ink(person.color) }}
    >
      {photo && photo !== failed ? (
        <span className="cardPhotoPair">
          <img className="cardPhoto" src={photo} referrerPolicy="no-referrer" onError={() => setFailed(photo)} alt="" />
          {!person.character && <span className="cardAlpacaBadge">
            <Portrait avatar={person.avatar} />
          </span>}
        </span>
      ) : person.character ? (
        <span className="characterInitial" aria-hidden="true">{Array.from(person.name.trim())[0] || "✦"}</span>
      ) : (
        <Portrait avatar={person.avatar} />
      )}
      <div>
        <strong>{person.name || "Your name"}</strong>
        <small>{person.character || person.avatar}</small>
        {progress && <small role="status">{progress}</small>}
      </div>
    </div>
  );
}
export function Customize({
  value,
  change,
  label,
  characters = false,
  slug,
  preview,
  onPhotoChange,
  onPhotoBusy,
  photoLabel,
  photoHint,
}: {
  value: Person;
  change: (p: Person) => void;
  label: string;
  characters?: boolean;
  slug: string;
  preview?: string | null;
  onPhotoChange: (photo: string | null) => void;
  onPhotoBusy?: (busy: boolean) => void;
  photoLabel?: string;
  photoHint?: string;
}) {
  const editCharacter = (character: string) => change({ ...value, character,
    characterId: character === value.character ? value.characterId : undefined });
  return (
    <fieldset className="customize">
      <legend>{label}</legend>
      <GuestPhotoInput
        label={photoLabel}
        hint={photoHint}
        hasPhoto={preview === undefined ? !!value.photoId : !!preview}
        onChange={(photo) => {
          if (photo && value.character) editCharacter("");
          onPhotoChange(photo);
        }}
        onBusy={onPhotoBusy}
      >
        <PlaceCard person={value} slug={slug} preview={preview} />
      </GuestPhotoInput>
      {characters ? <div className="characterEditor">
        <label>Describe your character
          <textarea maxLength={220} rows={2} value={value.character ?? ""}
            placeholder="A sleepy red panda baker with a mint apron"
            onChange={(e) => editCharacter(e.target.value)} />
        </label>
        <div className="characterIdeas" aria-label="Character ideas">
          {["A fox in a cranberry scarf", "A tiny dumpling chef", "A moon rabbit in glasses"].map(idea =>
            <button type="button" key={idea} aria-pressed={value.character === idea} onClick={() => editCharacter(idea)}>{idea}</button>
          )}
        </div>
        <small>Pick an idea or write your own. GMI draws your profile picture when you save your card.</small>
      </div> : <div className="picks">
        {alpacas.map((a) => (
          <button
            key={a}
            type="button"
            aria-pressed={a === value.avatar}
            onClick={() => change({ ...value, avatar: a })}
          >
            <Portrait avatar={a} />
            <span>{a}</span>
          </button>
        ))}
      </div>}
      <div className="colorTitle">Place card &amp; profile color</div>
      <div className="swatches">
        {colors.map(([name, color]) => (
          <button
            type="button"
            key={name}
            aria-label={name}
            aria-pressed={value.color === color}
            onClick={() => change({ ...value, color })}
          >
            <span style={{ background: color, color: ink(color) }}>
              {value.color === color ? "✓" : ""}
            </span>
          </button>
        ))}
        <label>
          Custom
          <input
            type="color"
            value={value.color}
            onChange={(e) => change({ ...value, color: e.target.value })}
          />
        </label>
      </div>
    </fieldset>
  );
}
