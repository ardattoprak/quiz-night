// Plays one video clip in step with the server clock, so every screen shows
// the same moment. It knows nothing about YouTube or <video>: each player
// gives it a small `Deck` to drive.
//
// The clip is prepared ahead of time (played muted for a moment, then paused
// on its first frame), so it starts at once instead of buffering first. While
// it plays, small differences are closed by playing a touch faster or slower,
// which nobody notices; it jumps only when a screen has fallen far behind.

export type DeckState = "loading" | "playing" | "buffering" | "paused" | "ended";

export interface Deck {
  state(): DeckState;
  /** Seconds since the start of the clip. */
  position(): number;
  seek(seconds: number): void;
  play(): void;
  pause(): void;
  setRate(rate: number): void;
  setMuted(muted: boolean): void;
  /** Called when the browser refuses to play with sound. */
  onRefused(fn: () => void): void;
}

/**
 * Wraps a deck so it can be let go of before its player is destroyed: late
 * calls then do nothing, where a destroyed YouTube player would throw.
 */
export function releasable(deck: Deck): { deck: Deck; release: () => void } {
  let live = true;
  const ifLive =
    <A extends unknown[]>(fn: (...args: A) => void) =>
    (...args: A) => {
      if (live) fn(...args);
    };
  return {
    deck: {
      state: () => (live ? deck.state() : "loading"),
      position: () => (live ? deck.position() : 0),
      seek: ifLive(deck.seek),
      play: ifLive(deck.play),
      pause: ifLive(deck.pause),
      setRate: ifLive(deck.setRate),
      setMuted: ifLive(deck.setMuted),
      onRefused: ifLive(deck.onRefused),
    },
    release: () => {
      live = false;
    },
  };
}

/** Farther apart than this, jump; closer, change the speed. */
const JUMP_SEC = 1.2;
const DRIFT_START = 0.08;
const DRIFT_STOP = 0.03;

const clamp = (n: number, min: number, max: number) => Math.min(max, Math.max(min, n));

/**
 * Decides how to correct a playing clip. `drift` is how many seconds it is
 * ahead (+) or behind (−). Returns a new speed, or how far past the wanted
 * moment to jump, or null to leave it alone.
 */
export function driftControl() {
  let rate = 1;
  // A jump takes a while to load; aim that much ahead. Learned from the last one.
  let lead = 0.15;
  let jumped = false;
  let jumpedAt = -Infinity;
  let pause = 3000;

  return (drift: number, atMs: number): { rate: number } | { jump: number } | null => {
    if (jumped) {
      jumped = false;
      lead = clamp(lead - drift, 0, 3);
    }
    const off = Math.abs(drift);
    if (off > JUMP_SEC && atMs - jumpedAt > pause) {
      // A slow connection must not be made to jump over and over.
      if (jumpedAt > -Infinity) pause = Math.min(pause * 2, 24_000);
      jumped = true;
      jumpedAt = atMs;
      rate = 1;
      return { jump: lead };
    }
    const crossed = (rate > 1 && drift > 0) || (rate < 1 && drift < 0);
    const wanted =
      off < DRIFT_STOP || crossed || (rate === 1 && off < DRIFT_START)
        ? 1
        : 1 + Math.sign(-drift) * clamp(Math.round(off * 20) / 20, 0.05, drift < 0 ? 0.25 : 0.2);
    if (wanted === rate) return null;
    rate = wanted;
    return { rate };
  };
}

export interface ClipOptions {
  /** Server time the clip starts at; null only prepares it. */
  startsAtMs: number | null;
  now: () => number;
  /** How long the clip is shown. */
  seconds: () => number;
  /** Keep the sound off. */
  silent: () => boolean;
  /** The browser refused to play it with sound; it goes on muted. */
  onBlocked: () => void;
}

const TICK_MS = 100;
/** Starting a prepared clip takes about this long. */
const START_LEAD_SEC = 0.05;
/** The position is not reliable right after a start or a jump. */
const SETTLE_MS = 300;

export function runClip(deck: Deck, { startsAtMs, now, seconds, silent, onBlocked }: ClipOptions) {
  let preparing = false;
  let prepared = false;
  let started = false;
  let loud = false;
  let quiet = false;
  let playingSince = 0;
  let pausedSince = 0;
  let retries = 0;
  const correct = driftControl();
  let startTimer: ReturnType<typeof setTimeout> | undefined;

  /** Sound was refused: carry on without it, so the picture stays in step. */
  const goQuiet = () => {
    if (quiet || !started) return;
    quiet = true;
    loud = false;
    deck.setMuted(true);
    deck.play();
    if (!silent()) onBlocked();
  };

  const tick = () => {
    const at = performance.now();
    const elapsed = startsAtMs == null ? -Infinity : (now() - startsAtMs) / 1000;
    const state = deck.state();

    if (elapsed >= seconds()) {
      if (state === "playing" || state === "buffering") deck.pause();
      return;
    }

    if (elapsed < -START_LEAD_SEC) {
      if (!preparing) {
        preparing = true;
        deck.setMuted(true);
        deck.setRate(1);
        deck.seek(0);
        deck.play();
      } else if (!prepared && state === "playing") {
        prepared = true;
        deck.pause();
        deck.seek(0);
      }
      // Do not wait for the next tick: start on the dot.
      const left = (-START_LEAD_SEC - elapsed) * 1000;
      if (left < TICK_MS * 1.5 && !startTimer) startTimer = setTimeout(tick, left);
      return;
    }

    if (!started) {
      started = true;
      if (!prepared) {
        deck.setMuted(true);
        // Joined in the middle of the clip.
        if (elapsed > 0.5) deck.seek(elapsed);
      }
      deck.play();
      return;
    }

    if (state === "paused") {
      // Stopped by the browser (sound not allowed) or by a media key.
      playingSince = 0;
      pausedSince ||= at;
      if (at - pausedSince < 500) return;
      pausedSince = at;
      retries += 1;
      if (retries >= 2 && loud && !quiet) goQuiet();
      else deck.play();
      return;
    }
    pausedSince = 0;
    if (state !== "playing") {
      playingSince = 0;
      return;
    }

    playingSince ||= at;
    // It always starts muted, which browsers allow, and gets its sound here;
    // the host can also switch the sound on and off in the middle.
    const wantSound = !silent() && !quiet;
    if (wantSound !== loud) {
      loud = wantSound;
      deck.setMuted(!wantSound);
    }
    if (at - playingSince > 1500) retries = 0;
    if (at - playingSince < SETTLE_MS) return;

    const step = correct(deck.position() - elapsed, at);
    if (!step) return;
    if ("jump" in step) {
      deck.setRate(1);
      deck.seek(elapsed + step.jump);
      playingSince = 0;
    } else {
      deck.setRate(step.rate);
    }
  };

  deck.onRefused(goQuiet);
  const timer = setInterval(tick, TICK_MS);
  tick();
  /** Stops driving the clip. */
  return () => {
    clearInterval(timer);
    clearTimeout(startTimer);
    deck.onRefused(() => {});
  };
}
