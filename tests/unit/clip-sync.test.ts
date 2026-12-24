import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { driftControl, releasable, runClip, type Deck, type DeckState } from "@/core/clip-sync";

/** A player that needs `loadMs` after every jump or first start before it moves. */
class FakeDeck implements Deck {
  pos = 0;
  rate = 1;
  muted = false;
  wants = false;
  readyAt = 0;
  buffered = false;
  seeks: number[] = [];
  refuseSound = false;
  refused = () => {};
  last = performance.now();
  constructor(public loadMs: number) {}
  advance() {
    const t = performance.now();
    const from = Math.max(this.last, this.readyAt);
    if (this.wants && t > from) this.pos += ((t - from) / 1000) * this.rate;
    this.last = t;
  }
  state(): DeckState {
    this.advance();
    return !this.wants ? (this.buffered ? "paused" : "loading") : performance.now() < this.readyAt ? "buffering" : "playing";
  }
  position() {
    this.advance();
    return this.pos;
  }
  seek(s: number) {
    this.advance();
    this.seeks.push(s);
    // Going back to the first frame it has already loaded is free.
    if (!(this.buffered && s === 0)) this.readyAt = performance.now() + this.loadMs;
    this.pos = s;
  }
  play() {
    this.advance();
    if (this.refuseSound && !this.muted) return this.refused();
    if (!this.buffered && !this.wants) this.readyAt = Math.max(this.readyAt, performance.now() + this.loadMs);
    this.wants = true;
    this.buffered = true;
  }
  pause() {
    this.advance();
    this.wants = false;
  }
  setRate(r: number) {
    this.advance();
    this.rate = r;
  }
  setMuted(m: boolean) {
    this.advance();
    this.muted = m;
    if (this.refuseSound && !m) this.wants = false;
  }
  onRefused(fn: () => void) {
    this.refused = fn;
  }
}

const start = (deck: Deck, startsAtMs: number | null, over = {}) =>
  runClip(deck, { startsAtMs, now: () => Date.now(), seconds: () => 20, silent: () => false, onBlocked: () => {}, ...over });

describe("clip sync", () => {
  beforeEach(() => void vi.useFakeTimers({ toFake: ["setTimeout", "clearTimeout", "setInterval", "clearInterval", "Date", "performance"] }));
  afterEach(() => void vi.useRealTimers());

  it("prepares the clip muted and starts it on time with sound", () => {
    const deck = new FakeDeck(1500);
    const at = Date.now() + 5000;
    start(deck, at);
    vi.advanceTimersByTime(4000);
    expect(deck.state()).toBe("paused");
    expect(deck.position()).toBe(0);
    expect(deck.muted).toBe(true);
    vi.advanceTimersByTime(2000);
    expect(deck.muted).toBe(false);
    expect(Math.abs(deck.position() - 1)).toBeLessThan(0.1);
  });

  it("brings screens with different connections to the same moment", () => {
    const at = Date.now() + 3000;
    const decks = [100, 1500, 3000, 4000].map((ms) => new FakeDeck(ms));
    decks.forEach((d) => start(d, at));
    vi.advanceTimersByTime(3000 + 14_000);
    for (const d of decks) expect(Math.abs(d.position() - 14)).toBeLessThan(0.1);
  });

  it("closes a small gap by speed, without a jump", () => {
    const deck = new FakeDeck(100);
    start(deck, Date.now() + 1000);
    vi.advanceTimersByTime(3000);
    const seeks = deck.seeks.length;
    deck.pos -= 0.6;
    vi.advanceTimersByTime(4000);
    expect(deck.seeks.length).toBe(seeks);
    expect(Math.abs(deck.position() - 6)).toBeLessThan(0.1);
    expect(deck.rate).toBe(1);
  });

  it("does not jump again and again on a connection that cannot keep up", () => {
    const control = driftControl();
    let jumps = 0;
    for (let ms = 0; ms < 30_000; ms += 100) {
      const step = control(-3, ms);
      if (step && "jump" in step) jumps++;
    }
    expect(jumps).toBeLessThanOrEqual(4);
  });

  it("aims ahead by as much as the last jump was late", () => {
    const control = driftControl();
    expect(control(-3, 0)).toEqual({ jump: 0.15 });
    control(-2, 1000); // landed two seconds late
    expect(control(-2, 3100)).toEqual({ jump: 2.15 });
  });

  it("leaves a player alone once it was let go of", () => {
    // YouTube's player throws on any call after it is destroyed.
    let destroyed = false;
    const call = () => {
      if (destroyed) throw new TypeError("Cannot read properties of null (reading 'src')");
    };
    const { deck, release } = releasable({
      state: () => (call(), "playing"),
      position: () => (call(), 1),
      seek: call,
      play: call,
      pause: call,
      setRate: call,
      setMuted: call,
      onRefused: call,
    });
    const stop = start(deck, Date.now() + 500);
    vi.advanceTimersByTime(1500);
    release();
    destroyed = true;
    vi.advanceTimersByTime(1000);
    stop();
    // The host's screen drops the start time and the player at the same moment.
    expect(() => start(deck, null)).not.toThrow();
    vi.advanceTimersByTime(1000);
  });

  it("goes on muted when the browser refuses sound", () => {
    const deck = new FakeDeck(100);
    deck.refuseSound = true;
    const onBlocked = vi.fn();
    start(deck, Date.now() + 1000, { onBlocked });
    vi.advanceTimersByTime(8000);
    expect(onBlocked).toHaveBeenCalledTimes(1);
    expect(deck.muted).toBe(true);
    expect(Math.abs(deck.position() - 7)).toBeLessThan(0.15);
  });

  it("stops at the end of its slot, and only prepares without a start time", () => {
    const deck = new FakeDeck(100);
    start(deck, Date.now() + 500, { seconds: () => 3 });
    vi.advanceTimersByTime(6000);
    expect(deck.state()).toBe("paused");
    expect(deck.position()).toBeLessThan(3.2);
    const waiting = new FakeDeck(100);
    start(waiting, null);
    vi.advanceTimersByTime(5000);
    expect(waiting.state()).toBe("paused");
    expect(waiting.position()).toBe(0);
  });
});
