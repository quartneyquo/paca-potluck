"use client";
import Link from "next/link";
import { useConvexAuth } from "convex/react";
import { useAuthActions } from "@convex-dev/auth/react";
import { CirclePlus, LogIn, LogOut, UtensilsCrossed } from "lucide-react";
import PublicHostLink from "./PublicHostLink";
export function Header() {
  const { isAuthenticated } = useConvexAuth(),
    { signOut } = useAuthActions();
  return (
    <header className="top">
      <div className="wrap bar">
        <Link href="/" className="brand" aria-label="Paca Potluck home">
          <img src="/art/logo.webp" alt="Paca Potluck" />
        </Link>
        <nav>
          {isAuthenticated && <PublicHostLink />}
          {isAuthenticated ? (
            <>
              <Link href="/" className="navHome">
                <UtensilsCrossed size={16} /> My table
              </Link>
              <Link className="btn red" href="/host">
                <CirclePlus size={16} /> Host a potluck
              </Link>
            </>
          ) : (
            <a className="btn red" href="/host?intent=signin">
              <LogIn size={17} aria-hidden="true" /> Host sign in
            </a>
          )}
          {isAuthenticated && (
            <button
              className="iconButton"
              aria-label="Sign out"
              onClick={() => void signOut()}
            >
              <LogOut size={17} />
            </button>
          )}
        </nav>
      </div>
    </header>
  );
}
export function Footer() {
  return (
    <footer className="wrap">
      <span>Paca Potluck</span>
      <details>
        <summary>Address data</summary>
        <p>
          Street ranges from the{" "}
          <a href="https://www2.census.gov/geo/tiger/TIGER2025/ADDRFEAT/">
            U.S. Census Bureau
          </a>
          , addresses from <a href="https://data.sf.gov/d/3mea-di5p">DataSF</a>,
          and postal names adapted from{" "}
          <a href="https://www.geonames.org/">GeoNames</a> under{" "}
          <a href="https://creativecommons.org/licenses/by/4.0/">CC BY 4.0</a>.
        </p>
      </details>
    </footer>
  );
}
