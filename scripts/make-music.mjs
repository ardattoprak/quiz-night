// Writes the two background loops from scratch: every sound here is computed,
// so the app ships no one else's music. Run `node scripts/make-music.mjs`
// (needs ffmpeg) after a change; the files in public/music are its output.
import { execFileSync } from "node:child_process";
import { mkdtempSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { fileURLToPath } from "node:url";

const RATE = 44100;
const hz = (note) => 440 * 2 ** ((note - 69) / 12);
const random = (seed) => () => (seed = (seed * 16807) % 2147483647) / 2147483647;

/** A stereo loop. Whatever rings past the end comes back at the start, so it repeats without a seam. */
class Loop {
  constructor(bpm, bars) {
    this.beat = 60 / bpm;
    this.size = Math.round(bars * 4 * this.beat * RATE);
    this.left = new Float32Array(this.size);
    this.right = new Float32Array(this.size);
  }

  /** `voice(t)` is the sound `t` seconds after its start; pan runs from -1 to 1. */
  add(atBeat, seconds, gain, pan, voice) {
    const start = Math.round(atBeat * this.beat * RATE);
    const l = gain * Math.cos(((pan + 1) * Math.PI) / 4);
    const r = gain * Math.sin(((pan + 1) * Math.PI) / 4);
    for (let i = 0; i < seconds * RATE; i++) {
      const fade = Math.min(1, (seconds - i / RATE) * 60);
      const v = voice(i / RATE) * fade;
      const at = (start + i) % this.size;
      this.left[at] += v * l;
      this.right[at] += v * r;
    }
  }

  save(name) {
    // One soft echo to the other side, then an even level.
    const delay = Math.round(this.beat * 0.75 * RATE);
    const [l, r] = [this.left.slice(), this.right.slice()];
    for (let i = 0; i < this.size; i++) {
      const from = (i - delay + this.size) % this.size;
      l[i] += this.right[from] * 0.16;
      r[i] += this.left[from] * 0.16;
    }
    let peak = 0;
    for (let i = 0; i < this.size; i++) peak = Math.max(peak, Math.abs(l[i]), Math.abs(r[i]));
    const pcm = Buffer.alloc(44 + this.size * 4);
    pcm.write("RIFF", 0);
    pcm.writeUInt32LE(36 + this.size * 4, 4);
    pcm.write("WAVEfmt ", 8);
    pcm.writeUInt32LE(16, 16);
    pcm.writeUInt16LE(1, 20);
    pcm.writeUInt16LE(2, 22);
    pcm.writeUInt32LE(RATE, 24);
    pcm.writeUInt32LE(RATE * 4, 28);
    pcm.writeUInt16LE(4, 32);
    pcm.writeUInt16LE(16, 34);
    pcm.write("data", 36);
    pcm.writeUInt32LE(this.size * 4, 40);
    for (let i = 0; i < this.size; i++) {
      pcm.writeInt16LE(Math.round(Math.tanh((l[i] / peak) * 1.25) * 27000), 44 + i * 4);
      pcm.writeInt16LE(Math.round(Math.tanh((r[i] / peak) * 1.25) * 27000), 46 + i * 4);
    }
    const wav = join(mkdtempSync(join(tmpdir(), "music-")), `${name}.wav`);
    writeFileSync(wav, pcm);
    const out = fileURLToPath(new URL(`../public/music/${name}.m4a`, import.meta.url));
    execFileSync("ffmpeg", ["-y", "-loglevel", "error", "-i", wav, "-c:a", "aac", "-b:a", "112k", "-map_metadata", "-1", out]);
  }
}

const TAU = Math.PI * 2;
/** Electric piano: a round tone with a short bell on top. */
const keys = (note) => {
  const f = hz(note);
  return (t) => (Math.sin(TAU * f * t + 1.6 * Math.exp(-t * 5) * Math.sin(TAU * f * t)) + 0.18 * Math.exp(-t * 14) * Math.sin(TAU * f * 7 * t)) * Math.exp(-t * 1.5) * Math.min(1, t * 200) * (1 + 0.1 * Math.sin(TAU * 4.4 * t));
};
const bass = (note) => {
  const f = hz(note);
  return (t) => (Math.sin(TAU * f * t) + 0.3 * Math.sin(TAU * 2 * f * t) + 0.1 * Math.sin(TAU * 3 * f * t)) * Math.exp(-t * 2.2) * Math.min(1, t * 150);
};
/** Marimba: a short wooden note. */
const mallet = (note) => {
  const f = hz(note);
  return (t) => (Math.sin(TAU * f * t) * Math.exp(-t * 7) + 0.35 * Math.sin(TAU * f * 3.93 * t) * Math.exp(-t * 22)) * Math.min(1, t * 700);
};
const kick = (t) => Math.sin(TAU * (48 * t + 7 * (1 - Math.exp(-t * 26)))) * Math.exp(-t * 9);
function noise(seed, decay, bright) {
  const r = random(seed);
  let last = 0;
  return (t) => {
    const x = r() * 2 - 1;
    const y = bright ? x - last : x * 0.5 + last * 0.5;
    last = x;
    return y * Math.exp(-t * decay);
  };
}

// Night drive: slow and warm, for the lobby and long questions ------------------
{
  const song = new Loop(82, 16);
  const swing = 0.08;
  const chords = [
    [41, [57, 60, 64, 67]], [40, [55, 59, 62, 67]], [38, [53, 57, 60, 64]], [36, [52, 55, 59, 62]],
    [45, [55, 60, 64, 67]], [38, [53, 57, 60, 65]], [43, [53, 57, 60, 64]], [36, [52, 55, 59, 64]],
  ];
  const tune = [
    [0, 76], [1.5, 79], [2, 81], [3.5, 79], [6, 76], [7, 74],
    [8, 72], [9.5, 74], [10, 76], [13, 72], [14, 69],
    [16, 72], [17.5, 76], [18, 79], [19.5, 76], [22, 74], [23, 72],
    [24, 74], [25.5, 76], [26, 74], [28, 72],
  ];
  for (let bar = 0; bar < 16; bar++) {
    const [root, notes] = chords[bar % 8];
    const b = bar * 4;
    notes.forEach((n, i) => {
      song.add(b + i * 0.02, 3, 0.15, -0.35 + i * 0.22, keys(n));
      if (bar % 2) song.add(b + 2.5 + swing + i * 0.015, 1.4, 0.09, -0.35 + i * 0.22, keys(n));
    });
    song.add(b, 1.6, 0.5, 0, bass(root));
    song.add(b + 2.5 + swing, 0.9, 0.36, 0, bass(root + (bar % 4 === 3 ? 7 : 0)));
    for (const at of [0, 2.5 + swing]) song.add(b + at, 0.4, 0.55, 0, kick);
    for (const at of [1, 3]) song.add(b + at, 0.22, 0.13, 0.05, noise(bar * 7 + at + 1, 24, false));
    for (let i = 0; i < 8; i++) song.add(b + i / 2 + (i % 2 ? swing : 0), 0.06, i % 2 ? 0.028 : 0.045, 0.3, noise(bar * 31 + i + 5, 70, true));
  }
  // The tune rests in the first eight bars of every other pass, so the loop does not wear out.
  for (const [at, n] of tune) song.add(32 + at + (at % 1 ? swing : 0), 2, 0.17, 0.2, keys(n));
  song.save("night-drive");
}

// Quick round: light and bouncy ------------------------------------------------
{
  const song = new Loop(112, 16);
  const chords = [[48, [64, 67, 72]], [45, [64, 69, 72]], [41, [65, 69, 72]], [43, [62, 67, 71]]];
  const riff = [0, 2, 1, 2, 0, 2, 1, 0];
  const tune = [[0, 79], [0.5, 76], [1, 79], [2, 84], [3, 81], [4, 81], [4.5, 79], [5, 76], [6, 72], [8, 77], [8.5, 76], [9, 77], [10, 81], [11, 84], [12, 83], [13, 79], [14, 74], [14.5, 76], [15, 79]];
  for (let bar = 0; bar < 16; bar++) {
    const [root, notes] = chords[bar % 4];
    const b = bar * 4;
    riff.forEach((k, i) => song.add(b + i / 2, 0.7, i % 2 ? 0.13 : 0.18, i % 2 ? 0.35 : -0.35, mallet(notes[k])));
    for (const [at, up] of [[0, 0], [1.5, 0], [2, 7], [3, 12], [3.5, 7]]) song.add(b + at, 0.5, 0.36, 0, bass(root - 12 + up));
    for (const at of [0, 2]) song.add(b + at, 0.3, 0.42, 0, kick);
    for (const at of [1, 3]) song.add(b + at, 0.14, 0.14, -0.1, noise(bar * 11 + at + 1, 34, false));
    for (let i = 0; i < 8; i++) song.add(b + i / 2, 0.04, i % 2 ? 0.05 : 0.025, 0.25, noise(bar * 17 + i + 3, 90, true));
  }
  for (const pass of [16, 48]) for (const [at, n] of tune) song.add(pass + at, 0.9, 0.2, 0.1, mallet(n));
  song.save("quick-round");
}
