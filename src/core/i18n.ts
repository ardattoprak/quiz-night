import { TR } from "./tr";

// The app speaks English and Turkish. English is written in the code itself;
// tr.ts holds the Turkish for each sentence. A sentence that is missing there
// shows in English, so a new text never breaks a screen.
// Another language: add it to LANGS and give it a file like tr.ts.

export type Lang = "en" | "tr";
export const LANGS: Lang[] = ["en", "tr"];

type Vars = Record<string, string | number>;
export type Say = (text: string, vars?: Vars) => string;

const WORDS: Record<Lang, Record<string, string>> = { en: {}, tr: TR };
const LOCALE: Record<Lang, string> = { en: "en-GB", tr: "tr-TR" };

let current: Lang = "en";

export function currentLang(): Lang {
  return current;
}

/** Called by lib/lang.ts, which knows what the person chose. */
export function setCurrentLang(lang: Lang) {
  current = lang;
}

export function translateTo(lang: Lang, text: string, vars?: Vars): string {
  const out = Object.hasOwn(WORDS[lang], text) ? WORDS[lang][text] : text;
  return vars ? out.replace(/\{(\w+)\}/g, (all, key) => (key in vars ? String(vars[key]) : all)) : out;
}

/** For code outside components; inside them `useSay()` also redraws on a change. */
export const translate: Say = (text, vars) => translateTo(current, text, vars);

export const locale = () => LOCALE[current];
export const formatNumber = (n: number) => n.toLocaleString(LOCALE[current]);
