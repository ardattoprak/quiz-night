export interface YouTubeRef {
  id: string;
  /** Start second from a `t=` or `start=` parameter, if the link had one. */
  start: number | null;
}

const ID = /^[A-Za-z0-9_-]{11}$/;

function parseTime(t: string | null): number | null {
  if (!t) return null;
  if (/^\d+$/.test(t)) return Number(t);
  const m = t.match(/^(?:(\d+)h)?(?:(\d+)m)?(?:(\d+)s)?$/);
  if (!m || !m[0]) return null;
  return Number(m[1] ?? 0) * 3600 + Number(m[2] ?? 0) * 60 + Number(m[3] ?? 0);
}

/** Accepts watch, youtu.be, shorts, embed and live links, or a bare id. */
export function parseYouTube(input: string): YouTubeRef | null {
  const raw = input.trim();
  if (ID.test(raw)) return { id: raw, start: null };
  let url: URL;
  try {
    url = new URL(raw.startsWith("http") ? raw : `https://${raw}`);
  } catch {
    return null;
  }
  const host = url.hostname.replace(/^(www\.|m\.|music\.)/, "");
  let id: string | null = null;
  if (host === "youtu.be") {
    id = url.pathname.slice(1).split("/")[0];
  } else if (host === "youtube.com" || host === "youtube-nocookie.com") {
    const [, kind, rest] = url.pathname.split("/");
    id = kind === "watch" ? url.searchParams.get("v") : ["shorts", "embed", "live", "v"].includes(kind) ? rest : null;
  }
  if (!id || !ID.test(id)) return null;
  return { id, start: parseTime(url.searchParams.get("t") ?? url.searchParams.get("start")) };
}

/** 92.5 → "1:32.5" */
export function formatTime(seconds: number): string {
  const tenths = Math.max(0, Math.round(seconds * 10));
  const total = Math.floor(tenths / 10);
  const h = Math.floor(total / 3600);
  const m = Math.floor((total % 3600) / 60);
  const s = String(total % 60).padStart(2, "0");
  const rest = tenths % 10 ? `.${tenths % 10}` : "";
  return h ? `${h}:${String(m).padStart(2, "0")}:${s}${rest}` : `${m}:${s}${rest}`;
}

/** Reads "1:32", "1:32.5", "1:02:03" or plain seconds; null when it is none of them. */
export function readTime(text: string): number | null {
  const parts = text.trim().replace(",", ".").split(":");
  if (parts.length > 3 || !parts.every((p, i) => (i === parts.length - 1 ? /^\d+(\.\d+)?$/ : /^\d+$/).test(p))) return null;
  return parts.reduce((sum, p) => sum * 60 + Number(p), 0);
}

export interface Clip {
  start: number;
  end: number;
}

/** The database allows clips of at most ten minutes. */
export const MAX_CLIP_SEC = 600;
export const MIN_CLIP_SEC = 1;
const DEFAULT_CLIP_SEC = 10;

const tenth = (n: number) => Math.round(n * 10) / 10;

/** Keeps a clip inside the video, at least a second long. */
export function fitClip({ start, end }: Clip, duration: number): Clip {
  const s = Math.min(Math.max(0, start), Math.max(0, duration - MIN_CLIP_SEC));
  const e = Math.min(Math.max(end, s + MIN_CLIP_SEC), duration, s + MAX_CLIP_SEC);
  return { start: tenth(s), end: tenth(e) };
}

/** A new video starts with a short clip; a video that is short anyway is used whole. */
export function firstClip(start: number, duration: number): Clip {
  return fitClip({ start, end: duration - start <= 30 ? duration : start + DEFAULT_CLIP_SEC }, duration);
}

/**
 * Moves the start. The end stays, unless the new start is past it or in quite
 * another part of the video; then the clip moves there with its length.
 */
export function moveStart(clip: Clip, start: number, duration: number): Clip {
  const length = clip.end - clip.start;
  const next = clip.end - start;
  const keepsEnd = next >= MIN_CLIP_SEC && (next <= 60 || next <= length + 30);
  return fitClip({ start, end: keepsEnd ? clip.end : start + length }, duration);
}

/** Moves the end. The start stays, unless the end is now before it. */
export function moveEnd(clip: Clip, end: number, duration: number): Clip {
  return fitClip({ start: end >= clip.start + MIN_CLIP_SEC ? clip.start : Math.max(0, end - (clip.end - clip.start)), end }, duration);
}
