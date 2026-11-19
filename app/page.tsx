"use client";
import Link from "next/link";
import {
  ArrowRight,
  ArrowUpRight,
  CalendarDays,
  Plus,
  Link2,
} from "lucide-react";
import { useConvexAuth, useQuery } from "convex/react";
import { api } from "@/convex/_generated/api";
import { dateLabel } from "@/lib/potluck";
export default function Home() {
  const { isAuthenticated } = useConvexAuth(),
    events = useQuery(api.potlucks.mine, isAuthenticated ? {} : "skip");
  return (
    <main className="wrap home">
      <section className="hero">
        <div className="heroText">
          <div className="eyebrow">
            <span className="line" />
            HOLIDAY POTLUCKS
          </div>
          <h1>
            Gather around
            <br />
            the <em>potluck table.</em>
          </h1>
          <p>
            Invite your people, plan the menu, and pick an alpaca for every
            place at the table.
          </p>
          <div className="actions">
            <Link href="/host" className="btn red">
              Host a potluck <ArrowRight size={17} />
            </Link>
            <Link href="/host?mode=partiful" className="textLink">
              <Link2 size={16} />
              Use a Partiful invite
            </Link>
            <Link href="/host?mode=luma" className="textLink">
              <Link2 size={16} />
              Use a Luma event
            </Link>
          </div>
        </div>
        <div className="heroArt">
          <img
            src="/art/harvest.webp"
            alt="Watercolor alpacas gathering around a Thanksgiving table"
          />
        </div>
      </section>
      <div className="sectionTitle">
        <div>
          <span className="eyebrow">INVITATIONS</span>
          <h2>Your gatherings</h2>
        </div>
      </div>
      <div className="eventGrid">
        {events?.map((e) => (
          <Link key={e.slug} href={"/invite/" + e.slug} className="eventTile">
            <img src={"/art/" + e.theme + ".webp"} alt="" />
            <div>
              <small>
                {e.luma
                  ? "Luma potluck table"
                  : e.partiful
                    ? "Partiful potluck table"
                    : "Paca Potluck invitation"}
              </small>
              <h3>{e.title}</h3>
              <span>
                <CalendarDays size={14} />
                {e.when ? dateLabel(e.when) : "Details on Partiful"}
              </span>
            </div>
            <ArrowUpRight size={19} />
          </Link>
        ))}
        <Link className="createTile" href="/host">
          <span className="round">
            <Plus size={22} />
          </span>
          <div>
            <h3>Create a gathering</h3>
            <p>Start with a date and a place.</p>
          </div>
          <ArrowRight size={18} />
        </Link>
      </div>
    </main>
  );
}
