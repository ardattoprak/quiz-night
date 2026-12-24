"use client";

// Effects are synthesised with the Web Audio API. Music is two short loops made
// for this app (scripts/make-music.mjs). A quiz can have its own song: that one
// plays once when a game opens, then a loop takes over. Players can switch the
// track or turn music off.

export type Channel = "music" | "sfx" | "video";
export type Track = "night" | "show";

export const TRACKS: Record<Track, { url: string; label: string }> = {
  night: { url: "/music/night-drive.m4a", label: "Night drive" },
  show: { url: "/music/quick-round.m4a", label: "Quick round" },
};

// Music, effects and question videos have their own volume (0-1); "muted"
// silences all of them, "musicOn" only the music.
interface Settings {
  muted: boolean;
  musicOn: boolean;
  music: number;
  sfx: number;
  video: number;
  track: Track;
}

// A new key whenever a default changes, so everyone gets the new one.
const SETTINGS_KEY = "qn-sound";
const DEFAULTS: Settings = { muted: false, musicOn: true, music: 0.1, sfx: 0.8, video: 0.5, track: "night" };

function loadSettings(): Settings {
  if (typeof window === "undefined") return DEFAULTS;
  try {
    return { ...DEFAULTS, ...JSON.parse(localStorage.getItem(SETTINGS_KEY) ?? "{}") };
  } catch {
    return DEFAULTS;
  }
}

let settings = loadSettings();
let ctx: AudioContext | null = null;
let master: GainNode | null = null;
let sfxOut: GainNode | null = null;
const listeners = new Set<() => void>();

function audio(): AudioContext | null {
  if (typeof window === "undefined") return null;
  if (!ctx) {
    ctx = new AudioContext();
    master = ctx.createGain();
    master.gain.value = settings.muted ? 0 : 1;
    master.connect(ctx.destination);
    sfxOut = ctx.createGain();
    sfxOut.gain.value = settings.sfx;
    sfxOut.connect(master);
  }
  return ctx;
}

/** Call from a click: browsers only allow sound after a user gesture. */
export function unlockAudio() {
  const c = audio();
  if (c && c.state === "suspended") c.resume();
}

export function soundSettings(): Settings {
  return settings;
}

const SERVER_SETTINGS = DEFAULTS;
export function serverSoundSettings(): Settings {
  return SERVER_SETTINGS;
}

function notify() {
  listeners.forEach((fn) => fn());
}

function apply() {
  localStorage.setItem(SETTINGS_KEY, JSON.stringify(settings));
  if (ctx && master && sfxOut) {
    master.gain.setTargetAtTime(settings.muted ? 0 : 1, ctx.currentTime, 0.02);
    sfxOut.gain.setTargetAtTime(settings.sfx, ctx.currentTime, 0.02);
  }
  if (song) {
    song.muted = settings.muted;
    fadeSong(musicLevel(), ducked ? 900 : 150);
  }
  notify();
}

/** The volume a question video should play at, mute included. */
export function videoVolume(s: Settings = settings) {
  return s.muted ? 0 : s.video;
}

let videoBefore = DEFAULTS.video;

/** The speaker button under a video: silence videos, or bring them back. */
export function toggleVideoSound() {
  if (videoVolume() > 0) {
    videoBefore = settings.video;
    settings = { ...settings, video: 0 };
  } else {
    settings = { ...settings, video: settings.video || videoBefore || DEFAULTS.video, muted: false };
  }
  apply();
}

export function setMuted(muted: boolean) {
  settings = { ...settings, muted };
  apply();
}

let lastPreview = 0;

export function setVolume(channel: Channel, value: number) {
  settings = { ...settings, [channel]: Math.min(1, Math.max(0, value)), muted: false };
  apply();
  // Let people hear the new effects level while they drag.
  if (channel === "sfx" && performance.now() - lastPreview > 180) {
    lastPreview = performance.now();
    sfx.join();
  }
}

export function onSoundChange(fn: () => void) {
  listeners.add(fn);
  return () => {
    listeners.delete(fn);
  };
}

function tone(freq: number, start: number, dur: number, type: OscillatorType, gain: number) {
  const c = audio();
  if (!c || !sfxOut) return;
  const osc = c.createOscillator();
  const g = c.createGain();
  osc.type = type;
  osc.frequency.value = freq;
  g.gain.setValueAtTime(0.0001, start);
  g.gain.exponentialRampToValueAtTime(gain, start + 0.01);
  g.gain.exponentialRampToValueAtTime(0.0001, start + dur);
  osc.connect(g).connect(sfxOut);
  osc.start(start);
  osc.stop(start + dur + 0.05);
}

function noise(start: number, dur: number, gain: number, freq = 6000) {
  const c = audio();
  if (!c || !sfxOut) return;
  const buf = c.createBuffer(1, Math.ceil(c.sampleRate * dur), c.sampleRate);
  const data = buf.getChannelData(0);
  for (let i = 0; i < data.length; i++) data[i] = (Math.random() * 2 - 1) * (1 - i / data.length);
  const src = c.createBufferSource();
  const filter = c.createBiquadFilter();
  filter.type = freq > 3000 ? "highpass" : "bandpass";
  filter.frequency.value = freq;
  const g = c.createGain();
  g.gain.value = gain;
  src.buffer = buf;
  src.connect(filter).connect(g).connect(sfxOut);
  src.start(start);
}

const midi = (n: number) => 440 * Math.pow(2, (n - 69) / 12);

export const sfx = {
  /** One clock tick per second while answers are open. */
  tick() {
    const c = audio();
    if (!c) return;
    tone(1050, c.currentTime, 0.04, "sine", 0.09);
    noise(c.currentTime, 0.02, 0.12);
  },
  /** The last five seconds: a sharper double beep. */
  hurry() {
    const c = audio();
    if (!c) return;
    tone(1568, c.currentTime, 0.09, "square", 0.06);
    tone(1976, c.currentTime + 0.11, 0.12, "square", 0.06);
  },
  go() {
    const c = audio();
    if (c) [72, 76, 79].forEach((n, i) => tone(midi(n), c.currentTime + i * 0.07, 0.25, "triangle", 0.18));
  },
  click() {
    const c = audio();
    if (c) tone(880, c.currentTime, 0.08, "sine", 0.15);
  },
  join() {
    const c = audio();
    if (c) [67, 74].forEach((n, i) => tone(midi(n), c.currentTime + i * 0.06, 0.15, "sine", 0.12));
  },
  correct() {
    const c = audio();
    if (c) [72, 76, 79, 84].forEach((n, i) => tone(midi(n), c.currentTime + i * 0.09, 0.35, "triangle", 0.2));
  },
  wrong() {
    const c = audio();
    if (!c) return;
    tone(midi(52), c.currentTime, 0.25, "sawtooth", 0.08);
    tone(midi(47), c.currentTime + 0.22, 0.45, "sawtooth", 0.08);
  },
  timeUp() {
    const c = audio();
    if (c) tone(midi(60), c.currentTime, 0.5, "square", 0.08);
  },
  /** A snare roll that speeds up, before the winner. */
  drumroll(seconds = 1.6) {
    const c = audio();
    if (!c) return;
    let t = 0;
    let gap = 0.09;
    while (t < seconds) {
      noise(c.currentTime + t, 0.06, 0.25 + (t / seconds) * 0.35, 1800);
      t += gap;
      gap = Math.max(0.035, gap * 0.94);
    }
  },
  fanfare() {
    const c = audio();
    if (!c) return;
    const t = c.currentTime;
    [
      [67, 0], [67, 0.15], [67, 0.3], [72, 0.45], [76, 0.75], [79, 1.05], [84, 1.35],
    ].forEach(([n, at]) => tone(midi(n), t + at, 0.5, "triangle", 0.2));
    [48, 55, 60].forEach((n) => tone(midi(n), t + 1.35, 1.4, "sine", 0.12));
  },
};

// Music ------------------------------------------------------------------

type Playing = "theme" | Track | null;

let song: HTMLAudioElement | null = null;
let playing: Playing = null;
let themeUrl: string | null = null;
let inGame = false;
let ducked = false;
let fadeTimer: ReturnType<typeof setInterval> | null = null;

const THEME_PLAYED_KEY = "qn-theme-played";

function musicLevel() {
  return ducked || !settings.musicOn ? 0 : settings.music;
}

function fadeSong(target: number, ms: number, then?: () => void) {
  const a = song;
  if (!a) return;
  if (fadeTimer) clearInterval(fadeTimer);
  const from = a.volume;
  const t0 = performance.now();
  fadeTimer = setInterval(() => {
    const k = Math.min(1, (performance.now() - t0) / ms);
    a.volume = Math.min(1, Math.max(0, from + (target - from) * k));
    if (k === 1) {
      if (fadeTimer) clearInterval(fadeTimer);
      then?.();
    }
  }, 30);
}

function themePlayed() {
  try {
    return sessionStorage.getItem(THEME_PLAYED_KEY) === themeUrl;
  } catch {
    return false;
  }
}

function startSong() {
  const a = song;
  if (!a || !settings.musicOn) return;
  // Starts quietly and swells to the music volume.
  const go = () => a.play().then(() => fadeSong(musicLevel(), 2500));
  go().catch(() => {
    // No click on this page yet: start with the first one.
    document.addEventListener("pointerdown", () => song === a && go().catch(() => {}), { once: true });
  });
}

function play(next: Exclude<Playing, null>) {
  if (fadeTimer) clearInterval(fadeTimer);
  song?.pause();
  const a = new Audio(next === "theme" ? themeUrl! : TRACKS[next].url);
  song = a;
  playing = next;
  a.volume = 0;
  a.muted = settings.muted;
  if (next === "theme") {
    // The quiz's song plays once per visit; then the background track takes over.
    try {
      sessionStorage.setItem(THEME_PLAYED_KEY, themeUrl!);
    } catch {}
    a.onended = () => song === a && play(settings.track);
  } else {
    a.loop = true;
  }
  startSong();
  notify();
}

/** What is playing now, for the sound menu. */
export function nowPlaying(): Playing {
  return playing;
}

/** Starts the game's music, once; the quiz's own song first if it has one. */
export function startMusic(quizSong: string | null) {
  if (inGame) return;
  inGame = true;
  themeUrl = quizSong;
  play(themeUrl && !themePlayed() ? "theme" : settings.track);
}

/** Switches the background track (and skips the theme if it is still on). */
export function nextTrack() {
  const track = playing === "theme" ? settings.track : settings.track === "night" ? "show" : "night";
  settings = { ...settings, track, musicOn: true };
  apply();
  if (inGame) play(track);
}

/** Music on or off; off pauses the song so it stops downloading too. */
export function setMusicOn(on: boolean) {
  settings = { ...settings, musicOn: on };
  apply();
  if (!song) return;
  if (on) startSong();
  else {
    const a = song;
    fadeSong(0, 300, () => a.pause());
  }
}

/** Lowers the music to nothing while a video plays, and brings it back after. */
export function duckMusic(on: boolean) {
  if (ducked === on) return;
  ducked = on;
  apply();
}

export function stopMusic() {
  inGame = false;
  ducked = false;
  if (fadeTimer) clearInterval(fadeTimer);
  fadeTimer = null;
  song?.pause();
  song = null;
  playing = null;
  notify();
}
