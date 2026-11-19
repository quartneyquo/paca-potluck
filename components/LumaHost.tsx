"use client";
import { track } from "@/lib/analytics";
import { useAuthToken } from "@convex-dev/auth/react";
import { useAction, useMutation, useQuery } from "convex/react";
import { useEffect, useRef, useState } from "react";
import { useRouter } from "next/navigation";
import Link from "next/link";
import { api } from "@/convex/_generated/api";
import { dateLabel, message, randomKey } from "@/lib/potluck";
import type { FunctionReturnType } from "convex/server";
import type { Id } from "@/convex/_generated/dataModel";

export default function LumaHost() {
  const token = useAuthToken();
  const listCalendars=useAction(api.lumaOAuth.calendars), listEvents=useAction(api.lumaOAuth.events);
  const [calendars,setCalendars]=useState<Array<{id:string;name:string}>>([]);
  const [calendar,setCalendar]=useState("");
  const [eventPage,setEventPage]=useState<FunctionReturnType<typeof api.lumaOAuth.events>|null>(null);
  const [loadingCalendars,setLoadingCalendars]=useState(false), [loadingEvents,setLoadingEvents]=useState(false);
  const setup = useAction(api.luma.setup),
    preview = useAction(api.luma.preview),
    connect = useAction(api.luma.connect);
  const add = useAction(api.luma.addCalendar),
    enable = useAction(api.luma.enableUpdates),
    disconnect = useMutation(api.lumaAccounts.disconnect);
  const accounts = useQuery(api.lumaAccounts.mine, {});
  const router = useRouter(),
    slug = useRef("");
  const [state, setState] = useState<FunctionReturnType<
    typeof api.luma.setup
  > | null>(null);
  const [selected, setSelected] = useState<Id<"lumaAccounts"> | "">("");
  const [apiKey, setApiKey] = useState(""),
    [label, setLabel] = useState("");
  const [link, setLink] = useState("");
  const [details, setDetails] = useState<FunctionReturnType<
    typeof api.luma.preview
  > | null>(null);
  const [error, setError] = useState(""),
    [busy, setBusy] = useState(false),
    [notice, setNotice] = useState("");
  const active = accounts?.filter((a) => a.active) ?? [];
  const accountId =
    selected && active.some((a) => a.id === selected)
      ? selected
      : active[0]?.id;
  const chosen = active.find((a) => a.id === accountId);
  useEffect(()=>{
    if(!accountId||chosen?.kind!=="oauth"){setCalendars([]);setCalendar("");setEventPage(null);return;}
    let live=true;setLoadingCalendars(true);setCalendars([]);setCalendar("");setEventPage(null);
    listCalendars({accountId}).then(rows=>{if(live){setCalendars(rows);setCalendar(rows[0]?.id||"");}}).catch(e=>{if(live)setError(message(e));}).finally(()=>{if(live)setLoadingCalendars(false);});
    return ()=>{live=false;};
  },[accountId,chosen?.kind,listCalendars]);
  useEffect(()=>{
    if(!accountId||chosen?.kind!=="oauth"||!calendar)return;
    let live=true;setLoadingEvents(true);setEventPage(null);
    listEvents({accountId,calendarId:calendar}).then(page=>{if(live)setEventPage(page);}).catch(e=>{if(live)setError(message(e));}).finally(()=>{if(live)setLoadingEvents(false);});
    return ()=>{live=false;};
  },[accountId,chosen?.kind,calendar,listEvents]);
  useEffect(()=>{
    const result=new URLSearchParams(location.search).get("luma");
    if(result==="connected")setNotice("Luma connected. Choose your calendar and event below.");
    if(result==="retry")setError("Luma sign-in was canceled or expired. Please connect again.");
  },[]);
  useEffect(() => {
    let live = true;
    setup({})
      .then((s) => {
        if (live) setState(s);
      })
      .catch((e) => {
        if (live) setError(message(e));
      });
    return () => {
      live = false;
    };
  }, [setup]);
  return (
    <main className="wrap personalPage formStack">
      <div className="pageHead">
        <span className="eyebrow">LUMA × PACA POTLUCK</span>
        <h1>
          Your guests.
          <br />
          <em>A little more alpaca.</em>
        </h1>
        <p>
          Connect your calendar, bring your event details over, and let your
          guests build the menu.
        </p>
      </div>
      <section className="panel formStack">
        <h2>Connect with Luma</h2>
        <p>
          Sign in to Luma, authorize Paca, then choose your calendar and event.
          No API key to copy.
        </p>
        <button
          className="btn red"
          disabled={busy || !token}
          onClick={async () => {
            setBusy(true);
            setError("");
            try {
              const response = await fetch("/api/luma/connect", {
                method: "POST",
                headers: { Authorization: "Bearer " + token },
              });
              const data = await response.json();
              if (!response.ok) throw Error();
              location.assign(data.url);
            } catch {
              setError("Could not start Luma sign-in. Please try again.");
              setBusy(false);
            }
          }}
        >
          Connect with Luma →
        </button>
      </section>
      <section className="panel formStack">
        <h2>Your Luma calendars</h2>
        {accounts === undefined && <p role="status">Loading your calendars…</p>}
        {active.map((a) => (
          <div className="privateEdit formStack" key={a.id}>
            <h3>{a.label}</h3>
            <p>
              {a.kind === "oauth"
                ? "Connected with Luma · RSVPs refresh every 2–3 minutes"
                : a.webhook
                ? "Automatic RSVP updates enabled"
                : "Connected · automatic updates need activation"}
            </p>
            <div className="actions">
              {!a.webhook && a.kind !== "oauth" && (
                <button
                  className="btn"
                  disabled={busy}
                  onClick={async () => {
                    setBusy(true);
                    setError("");
                    try {
                      await enable({ accountId: a.id });
                      setNotice(
                        "Activation requested. If updates remain pending, wait 90 seconds and retry.",
                      );
                    } catch (e) {
                      setError(message(e));
                    } finally {
                      setBusy(false);
                    }
                  }}
                >
                  Enable automatic updates
                </button>
              )}
              <button
                className="textLink"
                disabled={busy}
                onClick={async () => {
                  setBusy(true);
                  setError("");
                  try {
                    await disconnect({ id: a.id });
                    setDetails(null);
                    setNotice(
                      a.kind === "oauth" ? "Luma disconnected from Paca. Syncing and guest access are stopped. You can also revoke Paca in Luma’s connected apps." : "Calendar disconnected. Syncing and guest access are stopped. You can remove the Paca webhook in Luma’s Developer settings.",
                    );
                  } catch (e) {
                    setError(message(e));
                  } finally {
                    setBusy(false);
                  }
                }}
              >
                Disconnect calendar
              </button>
            </div>
          </div>
        ))}
        <details>
          <summary>Advanced: connect with an API key</summary>
          <form
            className="formStack"
            onSubmit={async (e) => {
              e.preventDefault();
              setBusy(true);
              setError("");
              setNotice("");
              try {
                const id = await add({ apiKey, label });
                setApiKey("");
                setLabel("");
                setSelected(id);
                setDetails(null);
                setNotice("Calendar connected. Choose an event below.");
              } catch (e) {
                setError(message(e));
              } finally {
                setBusy(false);
              }
            }}
          >
            <h3>
              {active.length ? "Add another calendar" : "Connect your calendar"}
            </h3>
            <p>
              Luma Plus is required. In your calendar, open{" "}
              <strong>Settings → Developer → API Keys</strong> and create a key
              for the calendar you want to connect.
            </p>
            <a
              className="textLink"
              href="https://luma.com/calendar/manage/api-keys"
              target="_blank"
              rel="noreferrer"
            >
              Open Luma calendar settings ↗
            </a>
            <label>
              Calendar name
              <input
                required
                maxLength={60}
                placeholder="e.g. My friends & family"
                value={label}
                onChange={(e) => setLabel(e.target.value)}
              />
            </label>
            <label>
              Calendar API key
              <input
                required
                type="password"
                autoComplete="off"
                spellCheck={false}
                maxLength={1000}
                value={apiKey}
                onChange={(e) => setApiKey(e.target.value)}
              />
            </label>
            <p className="sharedHint">
              Paca encrypts your key on the server. Connecting also creates a
              Paca webhook in this calendar for RSVP and event updates. Your key
              is never shown to guests or other hosts.
            </p>
            <button className="btn red" disabled={busy || !state?.calendar}>
              {busy ? "One moment…" : "Connect calendar & enable updates"}
            </button>
            {state && !state.calendar && (
              <p role="status">
                Calendar connections are temporarily unavailable. You can still
                host a standalone potluck.
              </p>
            )}
          </form>
        </details>
      </section>
      <section className="panel formStack">
        <h2>Import your potluck</h2>
        {active.length > 0 && (
          <label>
            Connected calendar
            <select
              value={accountId}
              disabled={busy}
              onChange={(e) => {
                setSelected(e.target.value as Id<"lumaAccounts">);
                setDetails(null);
              }}
            >
              {active.map((a) => (
                <option key={a.id} value={a.id}>
                  {a.label}
                </option>
              ))}
            </select>
          </label>
        )}
        {chosen?.kind === "oauth" && <div className="privateEdit formStack">
          <label>Your Luma calendar
            <select value={calendar} disabled={busy||loadingCalendars} onChange={e=>{setCalendar(e.target.value);setDetails(null);}}>
              {!calendars.length&&<option value="">{loadingCalendars?"Loading calendars…":"No calendars found"}</option>}
              {calendars.map(c=><option key={c.id} value={c.id}>{c.name}</option>)}
            </select>
          </label>
          {loadingEvents&&<p role="status">Loading your events…</p>}
          {eventPage?.entries.map(e=><button className="btn" key={e.id} disabled={busy} onClick={()=>{setLink(e.link);setDetails(null);}}>{e.title}</button>)}
          {eventPage&&!eventPage.entries.length&&<p>No upcoming events you manage on this page. Paste an event link below or load the next page.</p>}
          {eventPage?.next&&<button className="textLink" disabled={busy||loadingEvents} onClick={async()=>{
            if(!accountId||!eventPage.next)return;setLoadingEvents(true);setError("");
            try{const next=await listEvents({accountId,calendarId:calendar,cursor:eventPage.next});setEventPage({entries:[...eventPage.entries,...next.entries],next:next.next});}catch(e){setError(message(e));}finally{setLoadingEvents(false);}
          }}>Load more events</button>}
        </div>}
        <label>
          Luma event link
          <input
            type="url"
            value={link}
            disabled={busy}
            onChange={(e) => {
              setLink(e.target.value);
              setDetails(null);
            }}
            placeholder="https://luma.com/your-event"
          />
        </label>
        <button
          className="btn red"
          disabled={busy || !accountId || !link.trim()}
          onClick={async () => {
            if (!accountId) return;
            setBusy(true);
            setError("");
            try {
              setDetails(await preview({ link, accountId }));
            } catch (e) {
              setError(message(e));
            } finally {
              setBusy(false);
            }
          }}
        >
          Preview event
        </button>
        {details && (
          <div className="privateEdit formStack">
            <h3>{details.title}</h3>
            <p>{dateLabel(details.when)}</p>
            <p>
              {chosen?.kind === "oauth" ? "RSVP changes refresh automatically every 2–3 minutes." : chosen?.webhook
                ? "RSVP changes will sync automatically."
                : "You can sync manually until automatic updates are enabled."}
            </p>
            <button
              className="btn red"
              disabled={busy || !accountId}
              onClick={async () => {
                if (!accountId) return;
                setBusy(true);
                setError("");
                slug.current ||= randomKey();
                try {
                  const result = await connect({
                    link,
                    slug: slug.current,
                    accountId,
                  });
                  if (result === slug.current) track("potluck_created", "luma");
                  router.push("/invite/" + result);
                } catch (e) {
                  setError(message(e));
                  setBusy(false);
                }
              }}
            >
              Create my potluck table
            </button>
          </div>
        )}
        <p className="sharedHint">
          Guests verify their approved Luma RSVP email once, then choose an
          character, background color, and dish.
        </p>
        {state && !state.email && (
          <p role="status">
            Guest email verification is awaiting platform email setup. You can
            import your event, but wait to share its guest link until
            verification is ready.
          </p>
        )}
      </section>
      {error && (
        <p className="error" role="alert">
          {error}
        </p>
      )}
      {notice && <p role="status">{notice}</p>}
      <Link className="textLink" href="/host">
        Host a standalone potluck →
      </Link>
    </main>
  );
}
