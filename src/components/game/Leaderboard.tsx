"use client";

import { useEffect, useMemo, useState } from "react";
import { Avatar } from "@/components/ui";
import { useSay } from "@/lib/lang";
import { formatNumber } from "@/core/i18n";

export interface BoardRow {
  id: string;
  name: string;
  emoji: string;
  color?: string;
  score: number;
  rank: number;
  prevRank: number | null;
  gained: number;
}

const MEDALS: Record<number, string> = {
  1: "bg-linear-to-br from-yellow-200 to-amber-500 text-ink",
  2: "bg-linear-to-br from-slate-100 to-slate-400 text-ink",
  3: "bg-linear-to-br from-orange-200 to-orange-600 text-white",
};

export function AnimatedNumber({ from, to, ms = 900, delay = 0 }: { from: number; to: number; ms?: number; delay?: number }) {
  const [value, setValue] = useState(from);
  useEffect(() => {
    let raf = 0;
    const start = performance.now() + delay;
    const step = (t: number) => {
      const k = Math.min(1, Math.max(0, (t - start) / ms));
      setValue(Math.round(from + (to - from) * (1 - Math.pow(1 - k, 3))));
      if (k < 1) raf = requestAnimationFrame(step);
    };
    raf = requestAnimationFrame(step);
    return () => cancelAnimationFrame(raf);
  }, [from, to, ms, delay]);
  return <>{formatNumber(value)}</>;
}

/**
 * Rows slide in in their old order, scores count up, then everyone moves to
 * their new place with arrows for who climbed and who fell.
 */
export function Leaderboard({ rows, highlightId, max = 5, size = "sm" }: { rows: BoardRow[]; highlightId?: string | null; max?: number; size?: "sm" | "lg" }) {
  const say = useSay();
  const lg = size === "lg";
  const rowH = lg ? 78 : 64;
  const shown = useMemo(() => {
    const top = rows.slice(0, max);
    const me = rows.find((r) => r.id === highlightId);
    return me && !top.includes(me) ? [...top, me] : top;
  }, [rows, max, highlightId]);

  const before = useMemo(
    () => [...shown].sort((a, b) => (a.prevRank ?? a.rank) - (b.prevRank ?? b.rank)).map((r) => r.id),
    [shown],
  );
  const after = useMemo(() => shown.map((r) => r.id), [shown]);
  // Start in the old order, then slide to the new one.
  const key = after.join();
  const settleMs = lg ? 1200 + shown.length * 70 : 900;
  const [settled, setSettled] = useState<string | null>(null);
  useEffect(() => {
    const id = setTimeout(() => setSettled(key), settleMs);
    return () => clearTimeout(id);
  }, [key, settleMs]);
  const done = settled === key;
  const order = done ? after : before;

  const gap = shown.length > max ? 1 : 0;
  return (
    <ol className="relative w-full" style={{ height: (shown.length + gap) * rowH }} aria-label={say("Scores")}>
      {shown.map((r, i) => {
        let index = order.indexOf(r.id);
        if (index >= max) index += gap;
        const mine = r.id === highlightId;
        const rank = done ? r.rank : (r.prevRank ?? r.rank);
        const moved = r.prevRank != null ? r.prevRank - r.rank : 0;
        return (
          <li
            key={r.id}
            className="absolute inset-x-0 px-1 transition-transform duration-700 ease-[cubic-bezier(0.3,1.3,0.5,1)]"
            style={{ transform: `translateY(${index * rowH}px)`, height: rowH - 8, zIndex: done && moved > 0 ? 2 : 1 }}
          >
            <div
              className={`relative flex h-full w-full items-center gap-3 overflow-hidden rounded-2xl px-3 ${lg ? "animate-slide-in max-sm:gap-2 sm:px-4" : ""} ${
                mine ? "bg-frame text-ink shadow-lg" : "bg-veil/10"
              } ${done && moved > 0 && lg ? "ring-2 ring-ok/70" : ""}`}
              style={{ ...(r.color && !mine ? { boxShadow: `inset 6px 0 0 ${r.color}` } : {}), animationDelay: `${i * 70}ms` }}
            >
              {lg && rank === 1 && done && (
                <span className="pointer-events-none absolute inset-y-0 left-0 w-1/3 animate-shine bg-linear-to-r from-transparent via-white/25 to-transparent" aria-hidden />
              )}
              <span
                className={`grid shrink-0 place-items-center rounded-full font-display font-bold transition-colors duration-500 ${lg ? "h-8 w-8 text-lg sm:h-11 sm:w-11 sm:text-2xl" : "h-8 w-8 text-lg"} ${
                  MEDALS[rank] ?? (mine ? "bg-ink/10" : "bg-veil/10")
                }`}
              >
                {rank}
              </span>
              <Avatar id={r.emoji} size={lg ? 52 : 40} />
              {/* On a phone the badges go under the name, which would not fit beside them. */}
              <div className="flex min-w-0 flex-1 flex-col sm:flex-row sm:items-center sm:gap-3">
                <span className={`min-w-0 truncate font-bold sm:flex-1 ${lg ? "text-lg leading-tight sm:text-2xl" : "text-lg leading-tight"}`}>{r.name}</span>
                <div className="flex gap-1.5 empty:hidden sm:gap-3">
                  {done && moved !== 0 && (
                    <span
                      className={`animate-pop rounded-full px-2 text-xs font-bold sm:py-0.5 sm:text-sm ${moved > 0 ? "bg-ok text-white" : "bg-bad/80 text-white"}`}
                      aria-label={moved > 0 ? say("up {n}", { n: moved }) : say("down {n}", { n: -moved })}
                    >
                      {moved > 0 ? `▲${moved}` : `▼${-moved}`}
                    </span>
                  )}
                  {r.gained > 0 && (
                    <span
                      className={`animate-float-up rounded-full px-2 text-xs font-bold sm:py-0.5 sm:text-sm ${mine ? "bg-ink/10 text-ink" : "bg-accent/15 text-accent"}`}
                      style={{ animationDelay: `${300 + i * 70}ms` }}
                    >
                      +{formatNumber(r.gained)}
                    </span>
                  )}
                </div>
              </div>
              <span className={`font-display font-bold tabular-nums ${lg ? "text-right text-2xl sm:min-w-20 sm:text-3xl" : "text-2xl"}`}>
                <AnimatedNumber from={r.score - r.gained} to={r.score} delay={lg ? 300 + i * 70 : 0} />
              </span>
            </div>
          </li>
        );
      })}
      {gap > 0 && (
        <li className="absolute inset-x-0 text-center text-cream/50" style={{ transform: `translateY(${max * rowH + 8}px)` }}>
          ⋯
        </li>
      )}
    </ol>
  );
}
