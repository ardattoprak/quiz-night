"use client";

import { useSyncExternalStore } from "react";
import { setCurrentLang, translateTo, type Lang, type Say } from "@/core/i18n";

// The language of the app, kept on the device. Without a choice it follows the
// browser. A question's English answers (options_en) follow the same choice.

export const LANG_KEY = "qn-lang";
const listeners = new Set<() => void>();
let known: Lang | null = null;

function read(): Lang {
  if (known) return known;
  let saved: string | null = null;
  try {
    saved = localStorage.getItem(LANG_KEY);
  } catch {
    // Private mode: go by the browser.
  }
  known = saved === "tr" || saved === "en" ? saved : navigator.language.toLowerCase().startsWith("tr") ? "tr" : "en";
  setCurrentLang(known);
  return known;
}

export function setLang(lang: Lang) {
  known = lang;
  setCurrentLang(lang);
  // Capital letters follow the page's language: "i" becomes "İ" in Turkish.
  document.documentElement.lang = lang;
  try {
    localStorage.setItem(LANG_KEY, lang);
  } catch {
    // Private mode: the choice lasts for this page only.
  }
  listeners.forEach((fn) => fn());
}

function subscribe(fn: () => void) {
  listeners.add(fn);
  return () => {
    listeners.delete(fn);
  };
}

export function useLang(): Lang {
  return useSyncExternalStore(subscribe, read, () => "en");
}

const SAY: Record<Lang, Say> = {
  en: (text, vars) => translateTo("en", text, vars),
  tr: (text, vars) => translateTo("tr", text, vars),
};

/** The translator for components: `say("Start the game")`. */
export function useSay(): Say {
  return SAY[useLang()];
}
