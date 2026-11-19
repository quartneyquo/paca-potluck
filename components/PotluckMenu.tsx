"use client";
import { useEffect, useState } from "react";
import Link from "next/link";
import { useMutation, useQuery } from "convex/react";
import { useLumaKey } from "@/lib/useLumaKey";
import { useAuthToken } from "@convex-dev/auth/react";
import { makeFunctionReference } from "convex/server";
import { ArrowUpRight, Printer, Sparkles } from "lucide-react";
import type { FunctionReturnType } from "convex/server";
import { api } from "@/convex/_generated/api";
import type { EventInfo } from "@/lib/potluck";
import { TablePortrait } from "./TablePortrait";
import { MenuPaper } from "./MenuPaper";
import { illustrationPlan, menuSnapshot } from "@/lib/menu";

const automaticStatus = makeFunctionReference<"query", {slug: string; lumaKey?: string}, {message: string} | null>("menuUpdates:status");
type Table = FunctionReturnType<typeof api.potlucks.table>;
type Art = FunctionReturnType<typeof api.menuArt.view>;
function ArtControls({
  slug,
  menuKey,
  art,
}: {
  slug: string;
  menuKey: string;
  art: Art;
}) {
  const token = useAuthToken(),
    finish = useMutation(api.menuArt.finishAttempt);
  const [price, setPrice] = useState(""),
    [quotedModel, setQuotedModel] = useState(""),
    [coverage, setCoverage] = useState(""),
    [retry, setRetry] = useState(0),
    [connect, setConnect] = useState(false),
    [busy, setBusy] = useState(false),
    [error, setError] = useState("");
  const job = art?.job;
  useEffect(() => {
    if (new URLSearchParams(location.search).get("gmi") === "connect") {
      setConnect(true);
      setError(
        "GMI sign-in was interrupted. Connect again to illustrate these dishes.",
      );
    }
  }, []);
  async function call(op: string) {
    const r = await fetch(
      op === "connect" ? "/api/menu-art/connect" : "/api/menu-art",
      {
        method: "POST",
        headers: {
          "Content-Type": "application/json",
          Authorization: "Bearer " + token,
        },
        body: JSON.stringify({ op, slug, key: menuKey, price, model: quotedModel }),
      },
    );
    const data = await r.json();
    if (!r.ok || data.error) throw Error(data.error || "Try again.");
    return data;
  }
  async function act(op: string) {
    setBusy(true);
    setError("");
    try {
      const result = await call(op);
      if (result.url) location.assign(result.url);
      if (result.connect) setConnect(true);
      setPrice(result.price || "");
      setQuotedModel(result.model || "");
      if (result.featured?.length)
        setCoverage(
          result.featured.length === result.total
            ? "On the canvas · " + result.featured.join(" · ")
            : `Room for ${result.featured.length} of ${result.total} dishes in this painting. ${result.featured.join(" · ")}`,
        );
      else setCoverage("");
    } catch (e) {
      setError(e instanceof Error ? e.message : "Unable to reach GMI.");
    } finally {
      setBusy(false);
    }
  }
  useEffect(() => {
    if (!job?.requestId || connect || !token) return;
    let closed = false;
    let timer: ReturnType<typeof setTimeout>;
    async function check() {
      try {
        const r = await fetch("/api/menu-art", {
          method: "POST",
          headers: {
            "Content-Type": "application/json",
            Authorization: "Bearer " + token,
          },
          body: JSON.stringify({ op: "check", slug }),
        });
        const result = await r.json();
        if (closed) return;
        if (result.connect) {
          setConnect(true);
          return;
        }
        if (!r.ok) throw Error(result.error || "Try checking again.");
        if (result.pending) {
          const waiting =
            result.phase === "queued" || result.phase === "created";
          timer = setTimeout(check, waiting ? 20000 : 6000);
        }
      } catch (e) {
        if (!closed)
          setError(
            e instanceof Error
              ? e.message
              : "Could not check the illustration.",
          );
      }
    }
    timer = setTimeout(check, 1500);
    return () => {
      closed = true;
      clearTimeout(timer);
    };
  }, [job?.requestId, slug, connect, token, retry]);
  if (!job && art?.key === menuKey) return null;
  return (
    <div className="menuArtControls">
      {job && <p role="status">{!job.requestId
        ? "Submitting the illustration request to GMI…"
        : art?.processing ? "GMI is painting your menu." : "Queued at GMI."}</p>}
      {connect ? (
        <button className="btn" disabled={busy} onClick={() => act("connect")}>
          Connect your GMI account
        </button>
      ) : job ? (
        <>

          {error && job.requestId && (
            <button
              className="textLink"
              onClick={() => {
                setError("");
                setRetry((n) => n + 1);
              }}
            >
              Check again
            </button>
          )}
          {!job.requestId && (
            <details>
              <summary>Recover an interrupted request</summary>
              <p>
                Check your GMI job history first. Clearing this request allows a
                new paid generation.
              </p>
              <button
                className="textLink"
                onClick={() =>
                  finish({ slug, attempt: job.attempt }).catch(() =>
                    setError("Could not clear this request."),
                  )
                }
              >
                I checked GMI. Clear this request
              </button>
            </details>
          )}
        </>
      ) : (
        <>
          {art?.url && (
            <p>You can paint a new version for this event and menu.</p>
          )}
          {coverage && <p>{coverage}</p>}
          {price && (
            <p>
              One 16:9 illustration from Gemini 3.1 Flash-Lite Image using Paca’s mascot portraits and your menu. GMI’s quoted list price is ${price}.
            </p>
          )}
          <button
            className="btn"
            disabled={busy || !token}
            onClick={() => act(price ? "generate" : "quote")}
          >
            <Sparkles size={15} />
            {busy
              ? "Contacting GMI…"
              : price
                ? "Paint these dishes · $" + price
                : "Decorate menu with GMI"}
          </button>
        </>
      )}
      {error && <small role="alert">{error}</small>}
    </div>
  );
}

export default function PotluckMenu({
  event,
  table,
  full = false,
}: {
  event: EventInfo;
  table: Table | undefined;
  full?: boolean;
}) {
  const lumaKey = useLumaKey(event.slug);
  const automatic = useQuery(automaticStatus, { slug: event.slug, lumaKey: lumaKey || undefined });
  const art = useQuery(api.menuArt.view, {
    slug: event.slug,
    lumaKey: lumaKey || undefined,
  });
  const dishes = table?.filter((r) => r.going && r.dish.trim());
  const { key, legacyKey, names } = menuSnapshot(event, dishes ?? []);
  const image =
    art && (art.key === key || art.key === legacyKey) ? art.url : null;
  return (
    <section className="menuBlock" aria-label="Potluck menu">
      {table && <TablePortrait event={event} table={table} />}
      <MenuPaper
        event={event}
        dishes={dishes}
        linked={!!(event.partiful || event.luma)}
        image={
          image
            ? {
                url: image,
                alt:
                  art?.key === legacyKey
                    ? "Watercolor of the potluck dishes"
                    : `Watercolor for ${event.title} featuring ${illustrationPlan(event, names).featured.join(", ")}.`,
              }
            : null
        }
      />
      <div className="menuTools">
        {full ? (
          <button
            type="button"
            className="textLink"
            onClick={() => window.print()}
          >
            <Printer size={15} />
            Print menu
          </button>
        ) : (
          <Link className="textLink" href={"/invite/" + event.slug + "/menu"}>
            Open full menu <ArrowUpRight size={15} />
          </Link>
        )}
      </div>
      {automatic?.message && <p className="sampleArtStatus" role="status">{automatic.message}</p>}
      {automatic === null && !event.isHost && art?.pending && !image && (
        <p className="sampleArtStatus" role="status">
          {art.processing ? "GMI is painting your menu." : "Queued at GMI."}
        </p>
      )}
      {automatic === null && event.isHost &&
        (!!dishes?.length || !!art?.job) &&
        art !== undefined && (
          <ArtControls key={key} menuKey={key} slug={event.slug} art={art} />
        )}
    </section>
  );
}
