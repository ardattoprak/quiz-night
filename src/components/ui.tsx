"use client";

import Link from "next/link";
import { useEffect, useRef, useState, useSyncExternalStore, type ButtonHTMLAttributes, type ReactNode } from "react";
import { DOT_COLORS, OPTION_STYLES, type OptionShape } from "@/core/theme";
import { avatarUrl, loadMissingAvatar, useLibrary } from "@/lib/library";
import { LANGS, type Lang } from "@/core/i18n";
import { setLang, useLang, useSay } from "@/lib/lang";
import { TRACKS, nextTrack, nowPlaying, onSoundChange, serverSoundSettings, setMusicOn, setMuted, setVolume, soundSettings, unlockAudio, type Channel } from "@/lib/sound";

type Variant = "primary" | "secondary" | "danger" | "ghost" | "success";

const VARIANTS: Record<Variant, string> = {
  primary: "bg-frame text-ink shadow-[0_4px_0_var(--color-frame-dark)] hover:brightness-105",
  secondary: "bg-door-500 text-white shadow-[0_4px_0_#46236c] hover:brightness-110",
  success: "bg-ok text-white shadow-[0_4px_0_#1f6e30] hover:brightness-110",
  danger: "bg-bad text-white shadow-[0_4px_0_#9d1f1a] hover:brightness-110",
  ghost: "bg-veil/5 text-cream border border-veil/15 hover:bg-veil/10",
};

export function Button({
  variant = "primary",
  size = "md",
  className = "",
  ...props
}: ButtonHTMLAttributes<HTMLButtonElement> & { variant?: Variant; size?: "sm" | "md" | "lg" }) {
  const sizes = { sm: "px-3 py-1.5 text-sm rounded-lg", md: "px-5 py-2.5 rounded-xl", lg: "px-7 py-4 text-xl rounded-2xl" };
  return (
    <button
      {...props}
      className={`font-display font-bold tracking-wide uppercase transition active:translate-y-0.5 active:shadow-none disabled:cursor-not-allowed disabled:opacity-50 ${sizes[size]} ${VARIANTS[variant]} ${className}`}
    />
  );
}

/** A handwritten nudge that says what to do now. */
export function Hint({ children, className = "" }: { children: ReactNode; className?: string }) {
  return <p className={`-rotate-2 font-hand text-3xl leading-none text-accent ${className}`}>{children}</p>;
}

/**
 * Letters separated by red, yellow and blue dots. `lang` decides capitals:
 * English words keep a plain I ("QUIZ"), Turkish ones get their dotted İ.
 */
export function DottedTitle({ text, className = "", lang }: { text: string; className?: string; lang?: Lang }) {
  const uiLang = useLang();
  let dot = 0;
  return (
    <span lang={lang ?? uiLang} className={`font-marker tracking-[0.06em] text-title ${className}`} aria-label={text}>
      {text.toLocaleUpperCase(lang ?? uiLang).split(" ").map((word, w) => (
        <span key={w} className="mr-[0.45em] inline-block whitespace-nowrap last:mr-0" aria-hidden>
          {[...word].map((ch, i) => (
            <span key={i}>
              {ch === "İ" ? <DottedI /> : ch}
              {i < word.length - 1 && (
                <span className="mx-[0.14em] inline-block align-middle text-[0.4em]" style={{ color: DOT_COLORS[dot++ % 3] }}>
                  ●
                </span>
              )}
            </span>
          ))}
        </span>
      ))}
    </span>
  );
}

/** The marker font has no İ: its own I, with a dot drawn on top. */
function DottedI() {
  return (
    <span className="relative">
      I
      <span className="absolute top-[0.14em] left-1/2 h-[0.17em] w-[0.17em] -translate-x-1/3 rounded-full bg-current" />
    </span>
  );
}

export function Spinner({ label }: { label?: string }) {
  return (
    <div className="flex flex-col items-center gap-3 text-cream/70" role="status">
      <div className="h-10 w-10 animate-spin rounded-full border-4 border-frame border-t-transparent" />
      {label && <p>{label}</p>}
    </div>
  );
}

export function ShapeIcon({ shape, className = "h-6 w-6" }: { shape: OptionShape; className?: string }) {
  return (
    <svg viewBox="0 0 24 24" className={className} aria-hidden fill="currentColor">
      {shape === "triangle" && <path d="M12 3 22 20H2z" />}
      {shape === "diamond" && <path d="M12 2 22 12 12 22 2 12z" />}
      {shape === "circle" && <circle cx="12" cy="12" r="10" />}
      {shape === "square" && <rect x="3" y="3" width="18" height="18" rx="2" />}
    </svg>
  );
}

export function optionStyle(i: number) {
  return OPTION_STYLES[i % OPTION_STYLES.length];
}

/** Speaker button with a small panel: mute plus separate music and effects volume. */
export function SoundButton({ className = "" }: { className?: string }) {
  const say = useSay();
  const sound = useSyncExternalStore(onSoundChange, soundSettings, serverSoundSettings);
  const playing = useSyncExternalStore(onSoundChange, nowPlaying, () => null);
  const [open, setOpen] = useState(false);
  const box = useRef<HTMLDivElement>(null);

  useEffect(() => {
    if (!open) return;
    const close = (e: PointerEvent) => !box.current?.contains(e.target as Node) && setOpen(false);
    document.addEventListener("pointerdown", close);
    return () => document.removeEventListener("pointerdown", close);
  }, [open]);

  const slider = (channel: Channel, label: string, disabled = false) => (
    <label className={`flex items-center gap-3 text-sm ${disabled ? "opacity-40" : ""}`}>
      <span className="w-16">{label}</span>
      <input
        type="range"
        min={0}
        max={100}
        value={Math.round(sound[channel] * 100)}
        disabled={disabled}
        onChange={(e) => {
          unlockAudio();
          setVolume(channel, Number(e.target.value) / 100);
        }}
        className="flex-1 accent-frame"
        aria-label={say("{label} volume", { label })}
      />
      <span className="w-9 text-right text-xs tabular-nums opacity-70">{Math.round(sound[channel] * 100)}%</span>
    </label>
  );

  return (
    <div ref={box} className={`relative ${className}`}>
      <button
        type="button"
        onClick={() => {
          unlockAudio();
          setOpen((o) => !o);
        }}
        className="rounded-full bg-veil/10 px-3 py-2 text-lg hover:bg-veil/20"
        aria-label={say("Sound settings")}
        aria-expanded={open}
      >
        {sound.muted ? "🔇" : "🔊"}
      </button>
      {open && (
        <div className="absolute top-full right-0 z-30 mt-2 flex w-72 animate-pop flex-col gap-3 rounded-2xl border border-veil/15 bg-door-800 p-4 shadow-2xl">
          <div className="flex items-center gap-2">
            <span className="flex-1 text-sm font-bold">{say("🎵 Music")}</span>
            <button
              type="button"
              role="switch"
              aria-checked={sound.musicOn}
              onClick={() => setMusicOn(!sound.musicOn)}
              className={`rounded-full px-3 py-1 text-xs font-bold ${sound.musicOn ? "bg-ok text-white" : "bg-veil/15"}`}
            >
              {sound.musicOn ? say("On") : say("Off")}
            </button>
          </div>
          {slider("music", say("Level"), !sound.musicOn)}
          {playing && (
            <div className="flex items-center gap-2 rounded-xl bg-veil/10 px-3 py-2 text-sm">
              <span className="min-w-0 flex-1 truncate">
                {sound.musicOn ? say("Playing: ") : say("Up next: ")}
                <strong>{playing === "theme" ? say("This quiz's song") : say(TRACKS[playing].label)}</strong>
              </span>
              <button type="button" onClick={nextTrack} className="shrink-0 rounded-full bg-frame px-3 py-1 text-xs font-bold text-ink">
                {say("⏭ Change song")}
              </button>
            </div>
          )}
          <hr className="border-veil/10" />
          {slider("sfx", say("Effects"))}
          {slider("video", "Video")}
          <button
            type="button"
            onClick={() => setMuted(!sound.muted)}
            className="rounded-lg bg-veil/10 py-2 text-sm font-bold hover:bg-veil/20"
          >
            {sound.muted ? say("🔊 Turn on sound") : say("🔇 Mute everything")}
          </button>
        </div>
      )}
    </div>
  );
}

type Theme = "light" | "dark";
const THEME_KEY = "qn-theme";
const themeListeners = new Set<() => void>();
const readTheme = (): Theme => (document.documentElement.dataset.theme === "dark" ? "dark" : "light");
function subscribeTheme(fn: () => void) {
  themeListeners.add(fn);
  return () => {
    themeListeners.delete(fn);
  };
}

/** White (the default) or the purple dark theme; remembered on this device. */
export function ThemeToggle({ className = "" }: { className?: string }) {
  const say = useSay();
  const theme = useSyncExternalStore(subscribeTheme, readTheme, () => "light" as Theme);
  const next: Theme = theme === "dark" ? "light" : "dark";
  return (
    <button
      type="button"
      onClick={() => {
        document.documentElement.dataset.theme = next;
        try {
          localStorage.setItem(THEME_KEY, next);
        } catch {
          // Private mode: the theme lasts for this page only.
        }
        themeListeners.forEach((fn) => fn());
      }}
      className={`rounded-full bg-veil/10 px-3 py-2 text-lg hover:bg-veil/20 ${className}`}
      aria-label={next === "dark" ? say("Switch to the dark theme") : say("Switch to the light theme")}
      title={next === "dark" ? say("Dark theme") : say("Light theme")}
    >
      {theme === "dark" ? "☀️" : "🌙"}
    </button>
  );
}

/** The language of the app (and of the answers, when a quiz has them in English too). */
export function LangToggle({ className = "" }: { className?: string }) {
  const say = useSay();
  const lang = useLang();
  return (
    <div className={`inline-flex rounded-full bg-veil/10 p-1 ${className}`} role="group" aria-label={say("Language")}>
      {LANGS.map((l) => (
        <button
          key={l}
          type="button"
          lang={l}
          onClick={() => setLang(l)}
          aria-pressed={lang === l}
          aria-label={LANG_NAME[l]}
          className={`rounded-full px-2.5 py-1 text-sm font-bold transition ${lang === l ? "bg-frame text-ink" : "text-cream/70 hover:text-cream"}`}
        >
          {l.toUpperCase()}
        </button>
      ))}
    </div>
  );
}

const LANG_NAME: Record<Lang, string> = { en: "English", tr: "Türkçe" };

/** The same choice as one small button, for a phone's top bar. */
export function LangButton({ className = "" }: { className?: string }) {
  const lang = useLang();
  const next = LANGS[(LANGS.indexOf(lang) + 1) % LANGS.length];
  return (
    <button
      type="button"
      lang={next}
      onClick={() => setLang(next)}
      aria-label={LANG_NAME[next]}
      className={`grid size-10 shrink-0 place-items-center rounded-full bg-veil/10 font-bold transition hover:bg-veil/20 ${className}`}
    >
      {next.toUpperCase()}
    </button>
  );
}

/** Language and theme, in the corner of the pages outside a game. */
export function CornerTools() {
  return (
    <div className="fixed top-3 right-3 z-20 flex items-center gap-2">
      <LangToggle />
      <ThemeToggle />
    </div>
  );
}

/** A player's avatar: a picture from the library, or an emoji. */
export function Avatar({ id, size = 40, className = "" }: { id: string; size?: number | string; className?: string }) {
  const src = avatarUrl(useLibrary(), id);
  useEffect(() => {
    if (!src && id.startsWith("photo-")) loadMissingAvatar(id);
  }, [src, id]);
  if (!src) {
    // An emoji, or an avatar deleted since.
    const emoji = /^[\x00-\x7f]+$/.test(id) ? "🙂" : id;
    return (
      <span className={`inline-grid shrink-0 place-items-center ${className}`} style={{ width: size, height: size, fontSize: typeof size === "number" ? size * 0.7 : `calc(${size} * 0.7)` }} aria-hidden>
        {emoji}
      </span>
    );
  }
  return (
    // eslint-disable-next-line @next/next/no-img-element
    <img
      src={src}
      alt=""
      className={`shrink-0 rounded-full border-2 border-frame bg-white object-cover ${className}`}
      style={{ width: size, height: size }}
    />
  );
}

export function Notice({ tone = "info", children }: { tone?: "info" | "error" | "success"; children: ReactNode }) {
  const tones = {
    info: "border-door-300/40 bg-door-700/60",
    error: "border-bad/60 bg-bad/15",
    success: "border-ok/60 bg-ok/15",
  };
  return <div className={`rounded-xl border px-4 py-3 text-sm ${tones[tone]}`}>{children}</div>;
}

export function ConfigMissing() {
  const say = useSay();
  return (
    <main className="mx-auto flex w-full max-w-xl flex-1 flex-col justify-center gap-4 p-6">
      <DottedTitle text={say("Almost there")} className="text-4xl" />
      <p>{say("This copy of Quiz Night is not connected to a database yet.")}</p>
      <Link href="/setup" className="self-start rounded-xl bg-frame px-5 py-2.5 font-display font-bold text-ink uppercase">
        {say("Check the setup")}
      </Link>
    </main>
  );
}

export function TimerRing({ seconds, fraction }: { seconds: number; fraction: number }) {
  const say = useSay();
  const r = 26;
  const c = 2 * Math.PI * r;
  const urgent = seconds <= 5;
  return (
    <div className={`relative h-16 w-16 ${urgent ? "animate-pulse-soft" : ""}`} role="timer" aria-label={say("{n} seconds", { n: seconds })}>
      <svg viewBox="0 0 64 64" className="h-full w-full -rotate-90">
        <circle cx="32" cy="32" r={r} fill="color-mix(in srgb, var(--color-veil) 10%, transparent)" stroke="color-mix(in srgb, var(--color-veil) 15%, transparent)" strokeWidth="6" />
        <circle
          cx="32"
          cy="32"
          r={r}
          fill="none"
          stroke={urgent ? "var(--color-bad)" : "var(--color-frame)"}
          strokeWidth="6"
          strokeLinecap="round"
          strokeDasharray={c}
          strokeDashoffset={c * (1 - Math.max(0, Math.min(1, fraction)))}
          style={{ transition: "stroke-dashoffset 0.1s linear" }}
        />
      </svg>
      <span className="absolute inset-0 grid place-items-center font-display text-2xl font-bold">{seconds}</span>
    </div>
  );
}
