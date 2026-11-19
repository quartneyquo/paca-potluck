"use client";

import { useState } from "react";
import Link from "next/link";
import {
  ClerkFailed,
  ClerkLoaded,
  ClerkLoading,
  ClerkProvider,
  SignInButton,
  UserButton,
  useAuth,
} from "@clerk/react";
import { ConvexReactClient, useConvexAuth, useQuery } from "convex/react";
import { ConvexProviderWithClerk } from "convex/react-clerk";
import { api } from "@/convex/_generated/api";
import type { EventInfo } from "@/lib/potluck";
import { PlaceCard } from "./PlaceCard";
import RSVP from "./RSVP";

const guestClient = new ConvexReactClient(
  process.env.NEXT_PUBLIC_CONVEX_URL ?? "https://placeholder.convex.cloud",
);

function savedKey(slug: string) {
  try {
    const key = localStorage.getItem("paca.rsvp." + slug);
    return key && /^[a-f0-9]{64}$/.test(key) ? key : undefined;
  } catch {
    return undefined;
  }
}

function MySeat({ event }: { event: EventInfo }) {
  const [key] = useState(() => savedKey(event.slug));
  const [editing, setEditing] = useState<boolean | undefined>();
  const own = useQuery(api.potlucks.myReply, { slug: event.slug, key });
  if (own === undefined) return <p role="status">Finding your seat…</p>;
  if (editing ?? !own)
    return (
      <>
        {own?.needsLink && (
          <p>Save to link this browser’s place card to your guest account.</p>
        )}
        <RSVP
          event={event}
          editKey={key}
          initial={own}
          close={() => setEditing(false)}
        />
      </>
    );
  return (
    <>
      <h2>
        {own
          ? own.going
            ? "Your place at the table"
            : "Regrets sent"
          : event.partiful
            ? "Choose your place card"
            : "Will you join us?"}
      </h2>
      {own?.going && (
        <>
          <PlaceCard slug={event.slug} person={own.person} />
          {own.companion && <PlaceCard slug={event.slug} person={own.companion} />}
        </>
      )}
      {own?.needsLink && (
        <p>
          We found a place card saved in this browser. Review it and save to
          link it to your account.
        </p>
      )}
      <button className="btn red" onClick={() => setEditing(true)}>
        {own?.needsLink
          ? "Review and link my place card"
          : own
            ? event.partiful
              ? "Edit place cards"
              : "Edit my RSVP"
            : event.partiful
              ? "Make a place card"
              : "RSVP to this potluck"}
      </button>
    </>
  );
}

function SeatAccess({ event }: { event: EventInfo }) {
  const { isLoading, isAuthenticated } = useConvexAuth();
  const { userId } = useAuth();
  if (!userId) {
    const invite = "/invite/" + event.slug;
    return (
      <>
        <span className="eyebrow">YOUR SEAT</span>
        <h2>{event.partiful ? "Make your place card" : "Will you join us?"}</h2>
        <p>
          {event.partiful
            ? event.sharedCardsOpen
              ? "Sign in with the Paca account you used to create your place card."
              : "Open the personal link from your host to make your character and add a dish without signing up. If you already made a card with a Paca account, sign in to edit it."
            : "Verify your phone number or email to RSVP. Come back with the same sign-in to change your dish or plus-one."}
        </p>
        <SignInButton
          mode="modal"
          withSignUp
          forceRedirectUrl={invite}
          signUpForceRedirectUrl={invite}
        >
          <button className="btn red">
            {event.partiful ? "Use a Paca account" : "Continue to RSVP"}
          </button>
        </SignInButton>
      </>
    );
  }
  return (
    <>
      <div className="split">
        <span className="eyebrow">YOUR SEAT</span>
        <UserButton />
      </div>
      {isAuthenticated ? (
        <MySeat key={userId} event={event} />
      ) : isLoading ? (
        <p role="status">Connecting your guest account…</p>
      ) : (
        <p role="alert">
          We couldn’t connect your guest account. Refresh the invitation to try
          again.
        </p>
      )}
    </>
  );
}

export default function GuestSeat({ event }: { event: EventInfo }) {
  const [showAccount, setShowAccount] = useState(false);
  if (event.luma)
    return (
      <section className="panel formStack">
        <span className="eyebrow">YOUR LUMA PLACE CARD</span>
        <h2>
          {event.lumaCanceled
            ? "This gathering was canceled"
            : "Create your potluck character"}
        </h2>
        <p>
          {event.lumaCanceled
            ? "Check Luma for the latest from your host."
            : "Use your Luma RSVP email, choose your character and color, and add a dish. No new account."}
        </p>
        {!event.lumaCanceled && (
          <Link className="btn red" href={"/invite/" + event.slug + "/join"}>
            Make my character &amp; add a dish
          </Link>
        )}
      </section>
    );
  if (event.partiful && event.sharedCardsOpen && !showAccount)
    return (
      <section className="panel formStack">
        <span className="eyebrow">YOUR SEAT</span>
        <h2>Make your place card</h2>
        <p>
          Choose a character, choose your color, and add a dish. Just your name to
          get started.
        </p>
        <Link className="btn red" href={"/invite/" + event.slug + "/join"}>
          Make my character &amp; add a dish
        </Link>
        <button className="textLink" onClick={() => setShowAccount(true)}>
          Edit a card saved with my Paca account
        </button>
      </section>
    );
  const publishableKey = process.env.NEXT_PUBLIC_CLERK_PUBLISHABLE_KEY;
  const unavailable = (
    <p role="alert">Guest sign-in is unavailable. Please try again later.</p>
  );
  return (
    <section className="panel formStack">
      {publishableKey ? (
        <ClerkProvider
          publishableKey={publishableKey}
          afterSignOutUrl={"/invite/" + event.slug}
          appearance={{
            variables: { colorPrimary: "#9a302e", borderRadius: "0.8rem" },
          }}
        >
          <ClerkLoading>
            <p role="status">Opening guest sign-in…</p>
          </ClerkLoading>
          <ClerkFailed>{unavailable}</ClerkFailed>
          <ClerkLoaded>
            <ConvexProviderWithClerk client={guestClient} useAuth={useAuth}>
              <SeatAccess event={event} />
            </ConvexProviderWithClerk>
          </ClerkLoaded>
        </ClerkProvider>
      ) : (
        unavailable
      )}
    </section>
  );
}
