export interface Entry {
  id: string;
  name: string;
  score: number;
}

export interface Standing extends Entry {
  rank: number;
  /** Rank before the last question, when its points are known. */
  prevRank: number | null;
  gained: number;
}

/** Competition ranking: equal scores share a rank (1, 1, 3). */
function ranks(entries: Entry[]): Map<string, number> {
  const sorted = [...entries].sort((a, b) => b.score - a.score);
  const out = new Map<string, number>();
  sorted.forEach((e, i) => {
    const prev = sorted[i - 1];
    out.set(e.id, prev && prev.score === e.score ? out.get(prev.id)! : i + 1);
  });
  return out;
}

/**
 * Ranks entries by score. `gained` holds each entry's points from the last
 * question, which gives the rank they had before it (for the animation).
 */
export function standings(entries: Entry[], gained?: Record<string, number>): Standing[] {
  const now = ranks(entries);
  const before = gained
    ? ranks(entries.map((e) => ({ ...e, score: e.score - (gained[e.id] ?? 0) })))
    : null;
  return entries
    .map((e) => ({
      ...e,
      rank: now.get(e.id)!,
      prevRank: before ? before.get(e.id)! : null,
      gained: gained?.[e.id] ?? 0,
    }))
    .sort((a, b) => a.rank - b.rank || a.name.localeCompare(b.name, "tr"));
}
