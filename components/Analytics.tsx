"use client";
import { useEffect, useRef } from "react";
import { usePathname } from "next/navigation";
import { track } from "@/lib/analytics";

export default function Analytics() {
  const pathname = usePathname();
  const previous = useRef<string | undefined>(undefined);
  useEffect(() => {
    if (pathname !== previous.current) {
      previous.current = pathname;
      track("page_view");
    }
  }, [pathname]);
  return null;
}
