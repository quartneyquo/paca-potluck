"use client";
import { track } from "@/lib/analytics";
import { useState, useRef, useEffect } from "react";
import { useRouter } from "next/navigation";
import { useMutation, useAction } from "convex/react";
import { api } from "@/convex/_generated/api";
import { EventInfo, InviteDraft, message, randomKey } from "@/lib/potluck";
import { partifulLink, type PartifulDetails } from "@/lib/partiful";
import { dateLabel } from "@/lib/potluck";
import AddressField from "./AddressField";
import { ImagePlus, Sparkles, ArrowRight } from "lucide-react";
async function prepareCover(file: File) {
  if (
    !["image/jpeg", "image/png", "image/webp"].includes(file.type) ||
    file.size > 10 * 1024 * 1024
  )
    throw new Error("Choose a JPG, PNG or WebP under 10 MB.");
  const bitmap = await createImageBitmap(file);
  try {
    const scale = Math.min(1, 1280 / Math.max(bitmap.width, bitmap.height));
    const canvas = document.createElement("canvas");
    canvas.width = Math.max(1, Math.round(bitmap.width * scale));
    canvas.height = Math.max(1, Math.round(bitmap.height * scale));
    const ctx = canvas.getContext("2d");
    if (!ctx) throw new Error("Could not read that cover.");
    ctx.fillStyle = "#fff7ec";
    ctx.fillRect(0, 0, canvas.width, canvas.height);
    ctx.drawImage(bitmap, 0, 0, canvas.width, canvas.height);
    const blob = await new Promise<Blob | null>((resolve) =>
      canvas.toBlob(resolve, "image/jpeg", 0.8),
    );
    if (!blob || blob.size > 900000)
      throw new Error("Try a smaller cover image.");
    return blob;
  } finally {
    bitmap.close();
  }
}
export default function EventEditor({
  event,
  draft,
  done,
}: {
  event?: EventInfo;
  draft?: InviteDraft;
  done?: () => void;
}) {
  const linked = draft?.linked ?? false;
  const router = useRouter(),
    saveEvent = useMutation(api.potlucks.saveEvent),
    importPartiful = useAction(api.partiful.preview),
    upload = useAction(api.covers.upload),
    generate = useAction(api.covers.generate),
    clear = useMutation(api.potlucks.clearCover);
  const key = useRef(""),
    fileSeq = useRef(0);
  const [mode, setMode] = useState(Boolean(event?.partiful || linked)),
    [link, setLink] = useState(event?.partiful || draft?.link || "");
  const [title, setTitle] = useState(event?.title || draft?.title || ""),
    [host, setHost] = useState(event?.hostName || "");
  const [when, setWhen] = useState(event?.when || draft?.when || ""),
    [address, setAddress] = useState(event?.address || ""),
    [note, setNote] = useState(event?.description || "");
  const [plus, setPlus] = useState(event?.plus ?? true),
    [theme, setTheme] = useState<EventInfo["theme"]>(
      event?.theme || (linked ? "winter" : "harvest"),
    );
  const [file, setFile] = useState<Blob | null>(null),
    [preview, setPreview] = useState(""),
    [custom, setCustom] = useState(Boolean(event?.coverUrl));
  const [busy, setBusy] = useState(false),
    [reading, setReading] = useState(false),
    [err, setErr] = useState(""),
    [prompt, setPrompt] = useState(""),
    [gmi, setGmi] = useState(false);
  const canonical = partifulLink(link);
  const importing =
    mode && !(event?.partiful && canonical === partifulLink(event.partiful));
  const [imported, setImported] = useState<{
    url: string;
    details: PartifulDetails | null;
  } | null>(null);
  const [preferPartifulCover, setPreferPartifulCover] = useState(true);
  const fetching = Boolean(
    importing && canonical && imported?.url !== canonical,
  );
  const details =
    importing && imported?.url === canonical ? imported.details : null;
  const linkedImage =
    mode && preferPartifulCover
      ? importing
        ? details?.cover
        : event?.linkedCover
      : "";
  useEffect(() => {
    if (!importing || !canonical) return;
    let active = true;
    const timer = setTimeout(async () => {
      try {
        const details = await importPartiful({ link: canonical });
        if (active) setImported({ url: canonical, details });
      } catch {
        if (active) setImported({ url: canonical, details: null });
      }
    }, 350);
    return () => {
      active = false;
      clearTimeout(timer);
    };
  }, [canonical, importing, importPartiful]);
  useEffect(() => {
    if (!file) {
      setPreview("");
      return;
    }
    const url = URL.createObjectURL(file);
    setPreview(url);
    return () => URL.revokeObjectURL(url);
  }, [file]);
  async function submit(e: React.FormEvent) {
    e.preventDefault();
    setErr("");
    if (mode && !canonical) {
      setErr("Paste a Partiful event link, such as https://partiful.com/e/…");
      return;
    }
    if (fetching || busy) return;
    setBusy(true);
    key.current ||= event?.slug || randomKey();
    let saved = false;
    try {
      await saveEvent({
        slug: key.current,
        create: !event,
        title: importing
          ? details?.title || (canonical === draft?.link ? draft.title : "")
          : title,
        hostName: importing ? details?.hostName || "" : host,
        address: importing ? details?.address || "" : address,
        when: importing
          ? details?.when || (canonical === draft?.link ? draft.when : "")
          : when,
        description: importing ? details?.description || "" : note,
        linkedCover: linkedImage || "",
        plus,
        theme,
        partiful: mode ? canonical : "",
      });
      saved = true;
      if (!event) track("potluck_created", mode ? "partiful" : "paca");
      if (file)
        await upload({ slug: key.current, bytes: await file.arrayBuffer() });
      else if (event?.coverUrl && !custom) await clear({ slug: key.current });
      if (done) done();
      else router.push("/invite/" + key.current);
    } catch (ex) {
      if (saved && !event) {
        router.push("/invite/" + key.current + "?cover=retry");
        return;
      }
      setErr(message(ex));
    } finally {
      setBusy(false);
    }
  }
  return (
    <main className="wrap editor">
      <div className="pageHead">
        <span className="eyebrow">HOST STUDIO</span>
        <h1>{event ? "Edit your gathering" : "Create a gathering"}</h1>
      </div>
      <form className="editorGrid" onSubmit={submit}>
        <section className="panel formStack">
          <h2>Invitation details</h2>
          {!event && (
            <a className="textLink" href="/host?mode=luma">
              Already hosting on Luma? Connect your event →
            </a>
          )}
          <div className="seg">
            <button
              type="button"
              disabled={event?.sourceLocked}
              aria-pressed={!mode}
              onClick={() => setMode(false)}
            >
              Paca Potluck
            </button>
            <button
              type="button"
              disabled={event?.sourceLocked}
              aria-pressed={mode}
              onClick={() => setMode(true)}
            >
              Link Partiful
            </button>
          </div>
          {mode && (
            <label>
              Partiful event link
              <input
                value={link}
                disabled={event?.sourceLocked || busy}
                onChange={(e) => setLink(e.target.value)}
                required
                inputMode="url"
                placeholder="https://partiful.com/e/…"
              />
              <small>
                Paste the invite to bring its public details into your potluck
                table.
              </small>
            </label>
          )}
          {importing ? (
            <div aria-live="polite">
              {fetching ? (
                <p>Reading the Partiful invitation…</p>
              ) : details ? (
                <>
                  <h3>{details.title || "Partiful potluck"}</h3>
                  {details.when && <p>{dateLabel(details.when)}</p>}
                  <small>
                    Guests RSVP on Partiful and choose their dishes here.
                  </small>
                </>
              ) : (
                canonical && (
                  <p>
                    You can still create your table. Guests can open Partiful
                    for the event details.
                  </p>
                )
              )}
            </div>
          ) : (
            <>
              {" "}
              <label>
                Event name
                <input
                  required={!mode}
                  maxLength={90}
                  value={title}
                  onChange={(e) => setTitle(e.target.value)}
                  placeholder="Friendsgiving at Maya’s"
                />
              </label>
              <div className="two">
                <label>
                  Host name
                  <input
                    required={!mode}
                    value={host}
                    maxLength={60}
                    onChange={(e) => setHost(e.target.value)}
                    autoComplete="name"
                  />
                </label>
                <label>
                  Date and time · Pacific
                  <input
                    type="datetime-local"
                    required={!mode}
                    value={when}
                    onChange={(e) => setWhen(e.target.value)}
                  />
                </label>
              </div>
              <AddressField
                value={address}
                change={setAddress}
                required={!mode}
              />
              <label>
                Invitation note <small>(optional)</small>
                <textarea
                  rows={3}
                  value={note}
                  onChange={(e) => setNote(e.target.value)}
                  maxLength={1200}
                  placeholder="What should your guests know?"
                />
              </label>
            </>
          )}
          <label className="check">
            <input
              type="checkbox"
              checked={plus}
              disabled={!!event?.cards && event.plus}
              onChange={(e) => setPlus(e.target.checked)}
            />
            Allow one plus-one per guest
          </label>
        </section>
        <aside className="panel formStack">
          <h2>Event cover</h2>
          <img
            className="coverPreview"
            src={
              preview ||
              (custom && event?.coverUrl) ||
              linkedImage ||
              "/art/" + theme + ".webp"
            }
            referrerPolicy="no-referrer"
            alt="Selected event cover"
          />
          <div className="seg">
            {(["harvest", "winter"] as const).map((t) => (
              <button
                key={t}
                type="button"
                aria-pressed={!custom && !file && !linkedImage && theme === t}
                onClick={() => {
                  fileSeq.current++;
                  setReading(false);
                  setPreferPartifulCover(false);
                  setTheme(t);
                  setCustom(false);
                  setFile(null);
                }}
              >
                {t === "harvest" ? "Harvest table" : "Winter lights"}
              </button>
            ))}
          </div>
          <label className="btn upload">
            <ImagePlus size={16} />
            {reading ? "Preparing image…" : "Upload your cover"}
            <input
              type="file"
              accept="image/png,image/jpeg,image/webp"
              onChange={async (e) => {
                const f = e.target.files?.[0];
                e.target.value = "";
                if (!f) return;
                const rev = ++fileSeq.current;
                setReading(true);
                setErr("");
                try {
                  const b = await prepareCover(f);
                  if (rev === fileSeq.current) {
                    setFile(b);
                    setCustom(true);
                  }
                } catch (ex) {
                  if (rev === fileSeq.current)
                    setErr(
                      ex instanceof Error
                        ? ex.message
                        : "Could not read the file.",
                    );
                } finally {
                  if (rev === fileSeq.current) setReading(false);
                }
              }}
            />
          </label>
          {event?.canGenerate && (
            <>
              <button
                type="button"
                className="btn"
                onClick={() => setGmi(!gmi)}
              >
                <Sparkles size={16} />
                Create with GMI
              </button>
              {gmi && (
                <div className="formStack">
                  <label>
                    Cover prompt
                    <textarea
                      maxLength={1400}
                      value={prompt}
                      onChange={(e) => setPrompt(e.target.value)}
                    />
                  </label>
                  <small>
                    Gemini 3 Pro Image · 1K · estimated $0.134 per image.
                  </small>
                  <button
                    type="button"
                    className="btn"
                    disabled={busy || !prompt.trim()}
                    onClick={async () => {
                      setBusy(true);
                      setErr("");
                      try {
                        await generate({
                          slug: event.slug,
                          prompt,
                          key: randomKey(),
                        });
                        setCustom(true);
                        setFile(null);
                        setGmi(false);
                      } catch (ex) {
                        setErr(message(ex));
                      } finally {
                        setBusy(false);
                      }
                    }}
                  >
                    Generate and apply cover
                  </button>
                </div>
              )}
            </>
          )}
          <hr />
          <button className="btn red" disabled={busy || reading || fetching}>
            {busy
              ? "Saving…"
              : event
                ? "Save changes"
                : mode
                  ? "Create potluck table"
                  : "Create invitation"}
            <ArrowRight size={16} />
          </button>
          {done && (
            <button type="button" className="textLink" onClick={done}>
              Cancel
            </button>
          )}
          {err && (
            <div role="alert" className="error">
              {err}
            </div>
          )}
        </aside>
      </form>
    </main>
  );
}
