"use client";
import { useSyncExternalStore } from "react";
function subscribe(fn: () => void) {
  window.addEventListener("paca-luma-key", fn);
  window.addEventListener("hashchange", fn);
  window.addEventListener("storage", fn);
  return () => {
    window.removeEventListener("paca-luma-key", fn);
    window.removeEventListener("hashchange", fn);
    window.removeEventListener("storage", fn);
  };
}
export function useLumaKey(slug: string) {
  return useSyncExternalStore(
    subscribe,
    () => {
      const fragment = new URLSearchParams(location.hash.slice(1)).get("edit");
      if (fragment && /^[a-f0-9]{64}$/.test(fragment)) return fragment;
      try {
        const key = localStorage.getItem("paca.luma." + slug);
        return key && /^[a-f0-9]{64}$/.test(key) ? key : "";
      } catch {
        return "";
      }
    },
    () => "",
  );
}
export function rememberLumaKey(slug: string, key: string) {
  try {
    localStorage.setItem("paca.luma." + slug, key);
  } catch {
    /* The private edit link also restores access. */
  }
  history.replaceState(
    null,
    "",
    location.pathname + (key ? "#edit=" + key : ""),
  );
  window.dispatchEvent(new Event("paca-luma-key"));
}
