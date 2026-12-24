"use client";

import { useEffect } from "react";
import { useLang } from "@/lib/lang";

/** Shows the page once it is in the reader's language (see the script in app/layout.tsx). */
export function LangReady() {
  const lang = useLang();
  useEffect(() => {
    document.documentElement.lang = lang;
    const id = requestAnimationFrame(() => delete document.documentElement.dataset.wait);
    return () => cancelAnimationFrame(id);
  }, [lang]);
  return null;
}
