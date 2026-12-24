// Estimates how far the server clock is ahead of this device's clock, the
// NTP way: offset = serverTime - midpoint of the round trip.

export interface ClockSample {
  sentAt: number;
  receivedAt: number;
  serverMs: number;
}

export function sampleOffset(s: ClockSample): number {
  return s.serverMs - (s.sentAt + s.receivedAt) / 2;
}

/** Median offset of the faster half of the samples (slow round trips are noisy). */
export function estimateOffset(samples: ClockSample[]): number {
  if (samples.length === 0) return 0;
  const fastest = [...samples]
    .sort((a, b) => a.receivedAt - a.sentAt - (b.receivedAt - b.sentAt))
    .slice(0, Math.max(1, Math.ceil(samples.length / 2)));
  const offsets = fastest.map(sampleOffset).sort((a, b) => a - b);
  const mid = Math.floor(offsets.length / 2);
  return offsets.length % 2 ? offsets[mid] : (offsets[mid - 1] + offsets[mid]) / 2;
}

export async function measureOffset(
  fetchServerMs: () => Promise<number>,
  count = 5,
  now: () => number = Date.now,
): Promise<number> {
  const samples: ClockSample[] = [];
  for (let i = 0; i < count; i++) {
    const sentAt = now();
    const serverMs = await fetchServerMs();
    samples.push({ sentAt, receivedAt: now(), serverMs });
  }
  return estimateOffset(samples);
}
