"use client";
import { track } from "@/lib/analytics";
import { useState } from "react";
import { useAction, useMutation } from "convex/react";
import { api } from "@/convex/_generated/api";
import { EventInfo, message, Person, Reply } from "@/lib/potluck";
import { Customize } from "./PlaceCard";
export default function RSVP({
  event,
  editKey,
  personal,
  shared,
  luma,
  initial,
  close,
  saved,
}: {
  event: EventInfo;
  editKey?: string;
  personal?: { token: string; name: string };
  shared?: { key: string; create: boolean };
  luma?: { key: string; name: string; profilePhoto?: string };
  initial: Reply | null;
  close: () => void;
  saved?: () => void;
}) {
  const respond = useAction(api.guestRsvp.respond);
  const savePersonal = useMutation(api.partifulSeats.savePlaceCard);
  const saveShared = useMutation(api.sharedCards.save);
  const saveLuma = useMutation(api.lumaData.saveCard);
  const [guestPhoto, setGuestPhoto] = useState<string | null>();
  const [companionPhoto, setCompanionPhoto] = useState<string | null>();
  const [guestPhotoBusy, setGuestPhotoBusy] = useState(false);
  const [friendPhotoBusy, setFriendPhotoBusy] = useState(false);
  const external = !!(event.partiful || event.luma);
  const [guest, setGuest] = useState<Person>(
    initial?.person || {
      name: luma?.name ?? personal?.name ?? "",
      avatar: "Maple",
      color: "#fff4e0",
    },
  );
  const [friend, setFriend] = useState<Person>(
    initial?.companion || { name: "", avatar: "Juniper", color: "#d4e4c7" },
  );
  const [plus, setPlus] = useState(!!initial?.companion),
    [going, setGoing] = useState(initial?.going ?? true),
    [dish, setDish] = useState(initial?.dish || "");
  const [category, setCategory] = useState<Reply["category"]>(
      initial?.category || "Side",
    ),
    [busy, setBusy] = useState(false),
    [err, setErr] = useState("");
  const lumaPhoto = guestPhoto === undefined && !initial?.person.photoId ? luma?.profilePhoto : undefined;
  return (
    <form
      className="formStack"
      onSubmit={async (e) => {
        e.preventDefault();
        setBusy(true);
        setErr("");
        try {
          const fields = {
            slug: event.slug,
            guestPhoto,
            companionPhoto: plus && going ? companionPhoto : undefined,
            person: guest,
            companion: going && plus ? friend : null,
            going,
            dish,
            category,
          };
          if (luma) await saveLuma({ ...fields, key: luma.key, useLumaPhoto: !!lumaPhoto });
          else if (personal)
            await savePersonal({ ...fields, token: personal.token });
          else if (shared) await saveShared({ ...fields, ...shared });
          else await respond({ ...fields, key: editKey });
          if (going && !initial?.going) {
            if (external) track("guest_card_created", event.luma ? "luma" : "partiful");
            else track("rsvp_confirmed", "paca");
          }
          saved?.();
          close();
        } catch (ex) {
          setErr(message(ex));
        } finally {
          setBusy(false);
        }
      }}
    >
      <h2>{external ? "Your potluck place card" : "Your RSVP"}</h2>
      {!external && (
        <div className="seg" aria-label="Attendance">
          <button
            type="button"
            onClick={() => setGoing(true)}
            aria-pressed={going}
          >
            Going
          </button>
          <button
            type="button"
            onClick={() => setGoing(false)}
            aria-pressed={!going}
          >
            Can’t make it
          </button>
        </div>
      )}
      {personal || luma ? (
        <p>
          Hi {luma?.name ?? personal?.name}! Make your character card and add what
          you’re bringing.
        </p>
      ) : (
        <label>
          Your name
          <input
            required
            autoComplete="given-name"
            maxLength={60}
            value={guest.name}
            onChange={(e) => setGuest({ ...guest, name: e.target.value })}
          />
        </label>
      )}
      {going && (
        <>
          {lumaPhoto && <p className="sharedHint">Your Luma profile photo is filled in. You can change or remove it before saving.</p>}
          <Customize
            value={guest}
            change={setGuest}
            label="Your character"
            characters={event.characterPortraitsEnabled}
            slug={event.slug}
            preview={guestPhoto === undefined ? lumaPhoto : guestPhoto}
            onPhotoChange={setGuestPhoto}
            onPhotoBusy={setGuestPhotoBusy}
          />
          {event.plus && (
            <label className="check">
              <input
                type="checkbox"
                checked={plus}
                onChange={(e) => setPlus(e.target.checked)}
              />
              {event.luma
                ? "Make a card for my extra Luma ticket"
                : event.partiful
                  ? "Make a card for my Partiful plus-one"
                  : "I’m bringing a plus-one"}
            </label>
          )}
          {plus && event.plus && (
            <>
              <label>
                Plus-one’s name (optional)
                <input
                  value={friend.name}
                  maxLength={60}
                  onChange={(e) =>
                    setFriend({ ...friend, name: e.target.value })
                  }
                />
              </label>
              <Customize
                value={friend}
                change={setFriend}
                label="Your plus-one’s character"
                characters={event.characterPortraitsEnabled}
                slug={event.slug}
                preview={companionPhoto}
                onPhotoChange={setCompanionPhoto}
                onPhotoBusy={setFriendPhotoBusy}
                photoLabel="Plus-one’s photo"
                photoHint="Add a photo your plus-one wants to share in the group picture."
              />
            </>
          )}
          <label>
            What will you bring? <small>(optional)</small>
            <input
              placeholder="e.g. Brown butter cornbread"
              value={dish}
              maxLength={100}
              onChange={(e) => setDish(e.target.value)}
            />
          </label>
          {dish.trim() && (
            <label>
              Dish category
              <select
                value={category}
                onChange={(e) =>
                  setCategory(e.target.value as Reply["category"])
                }
              >
                {["Main", "Side", "Dessert", "Drink", "Other"].map((c) => (
                  <option key={c}>{c}</option>
                ))}
              </select>
            </label>
          )}
        </>
      )}
      <button
        className="btn red"
        disabled={
          busy || (going && (guestPhotoBusy || (plus && friendPhotoBusy)))
        }
      >
        {busy
          ? "Saving…"
          : external
            ? "Save place cards"
            : going
              ? "Confirm RSVP"
              : "Send regrets"}
      </button>
      {((!personal && !shared && !luma) || initial) && (
        <button type="button" className="textLink" onClick={close}>
          Cancel
        </button>
      )}
      {err && (
        <p className="error" role="alert">
          {err}
        </p>
      )}
    </form>
  );
}
