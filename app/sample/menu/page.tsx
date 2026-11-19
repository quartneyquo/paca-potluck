"use client";

import Link from "next/link";
import { useQuery } from "convex/react";
import { api } from "@/convex/_generated/api";
import { PlaceCard } from "@/components/PlaceCard";
import PotluckMenu from "@/components/PotluckMenu";
import { sampleSlug } from "@/lib/sampleMenu";

export default function SampleHolidayMenu() {
  const event = useQuery(api.potlucks.invite, { slug: sampleSlug });
  const table = useQuery(api.potlucks.table, { slug: sampleSlug });
  return (
    <main className="wrap menuPage">
      <nav className="menuNav" aria-label="Sample menu">
        <Link className="textLink" href="/">
          ← Paca Potluck
        </Link>
        <span>Sample menu</span>
      </nav>
      {event === undefined && <p role="status">Loading the sample menu…</p>}
      {event === null && <p>This sample menu is unavailable.</p>}
      {event && <PotluckMenu event={event} table={table} full />}
      {!!table?.length && (
        <section className="samplePlaceCards" aria-labelledby="place-cards">
          <h2 id="place-cards">At the table</h2>
          <div>
            {table
              .filter((row) => row.going)
              .map(({ id, person }) => (
                <PlaceCard slug={sampleSlug} key={id} person={person} />
              ))}
          </div>
        </section>
      )}
    </main>
  );
}
