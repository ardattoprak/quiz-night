"use client";

import { useEffect, useState } from "react";
import confetti from "canvas-confetti";
import { sfx } from "@/lib/sound";
import { Avatar } from "@/components/ui";
import { AnimatedNumber, type BoardRow } from "./Leaderboard";
import { useSay } from "@/lib/lang";
import { formatNumber } from "@/core/i18n";

/** The three spots on stage, from left to right. */
const SPOTS = [2, 1, 3];
/** How a spot looks depends on the rank of who stands there, so a tie shares a step. */
const STEPS: Record<number, { height: string; avatar: number; block: string; medal: string }> = {
  1: { height: "h-48 sm:h-60", avatar: 112, block: "from-yellow-200 via-amber-300 to-amber-500 text-ink", medal: "🥇" },
  2: { height: "h-36 sm:h-44", avatar: 84, block: "from-slate-100 to-slate-400 text-ink", medal: "🥈" },
  3: { height: "h-28 sm:h-32", avatar: 76, block: "from-orange-200 to-orange-600 text-white", medal: "🥉" },
};

// Third at once, second a little later, a drum roll, then the winner.
const SHOW_AT: Record<number, number> = { 3: 500, 2: 1900, 1: 5000 };
const DRUMROLL_AT = 3200;
const COLORS = ["#E4312B", "#F4C430", "#2E76D2", "#6B3FA0"];

function celebrate() {
  sfx.fanfare();
  confetti({ particleCount: 180, spread: 100, origin: { y: 0.55 }, colors: COLORS });
  const end = performance.now() + 3500;
  const id = setInterval(() => {
    if (performance.now() > end) return clearInterval(id);
    confetti({ particleCount: 6, angle: 60, spread: 55, origin: { x: 0, y: 0.7 }, colors: COLORS });
    confetti({ particleCount: 6, angle: 120, spread: 55, origin: { x: 1, y: 0.7 }, colors: COLORS });
  }, 120);
  return id;
}

export function Podium({ rows, highlightId }: { rows: BoardRow[]; highlightId?: string | null }) {
  const say = useSay();
  const [shown, setShown] = useState<number[]>([]);
  const [rolling, setRolling] = useState(false);

  useEffect(() => {
    let burst: ReturnType<typeof setInterval> | undefined;
    const timers = [
      ...[3, 2, 1].map((place) =>
        setTimeout(() => {
          setShown((s) => [...s, place]);
          if (place === 1) {
            setRolling(false);
            burst = celebrate();
          } else sfx.click();
        }, SHOW_AT[place]),
      ),
      setTimeout(() => {
        setRolling(true);
        sfx.drumroll(1.7);
      }, DRUMROLL_AT),
    ];
    return () => {
      timers.forEach(clearTimeout);
      clearInterval(burst);
    };
  }, []);

  const rest = rows.slice(3, 10);
  const all = shown.includes(1);

  return (
    <div className="relative flex w-full flex-col items-center gap-6">
      {/* Two spotlights over the stage. */}
      <div
        className="pointer-events-none absolute inset-x-0 -top-10 bottom-0 opacity-70"
        style={{
          background:
            "radial-gradient(ellipse 30% 70% at 30% 0%, color-mix(in srgb, var(--color-frame) 22%, transparent), transparent 70%), radial-gradient(ellipse 30% 70% at 70% 0%, color-mix(in srgb, var(--color-frame) 22%, transparent), transparent 70%)",
        }}
        aria-hidden
      />
      <div className="relative flex w-full items-end justify-center gap-2 sm:gap-4">
        {SPOTS.map((spot) => {
          // Rows come sorted by rank, and rank n never comes before row n.
          const r = rows[spot - 1];
          const rank = r?.rank ?? spot;
          const { height, avatar, block, medal } = STEPS[rank];
          const visible = shown.includes(rank);
          const suspense = rank === 1 && !visible;
          return (
            <div key={spot} className={`flex flex-col items-center ${spot === 1 ? "w-[38%] max-w-60" : "w-[31%] max-w-52"}`}>
              <div className="mb-2 flex min-h-24 flex-col items-center justify-end text-center">
                {suspense ? (
                  <span className={`text-5xl ${rolling ? "animate-shake" : "opacity-40"}`} aria-label={say("The winner is about to be shown")}>
                    {rolling ? "🥁" : "❔"}
                  </span>
                ) : visible && r ? (
                  <div className="flex animate-pop flex-col items-center">
                    {rank === 1 && <span className="animate-bounce-soft text-4xl" aria-hidden>👑</span>}
                    <Avatar
                      id={r.emoji}
                      size={spot === 1 ? avatar : Math.min(avatar, 84)}
                      className={`border-4 shadow-2xl ${rank === 1 ? "border-frame ring-4 ring-frame/40" : ""}`}
                    />
                    <span className={`mt-1 max-w-full truncate px-1 font-bold ${spot === 1 ? "text-2xl" : "text-lg"} ${r.id === highlightId ? "text-accent" : ""}`}>
                      {r.name}
                    </span>
                    <span className="font-display text-xl text-cream/80 tabular-nums">
                      <AnimatedNumber from={0} to={r.score} ms={1400} />
                    </span>
                  </div>
                ) : (
                  !r && visible && <span className="text-cream/40">—</span>
                )}
              </div>
              {/* The stage rises first; people step onto it one by one. */}
              <div
                className={`relative flex w-full origin-bottom animate-grow-up flex-col items-center justify-start overflow-hidden rounded-t-2xl bg-linear-to-b pt-3 shadow-[inset_0_-10px_0_rgb(0_0_0/0.12)] ${height} ${block}`}
                style={{ animationDelay: `${(3 - spot) * 120}ms` }}
              >
                {rank === 1 && visible && (
                  <span className="pointer-events-none absolute inset-y-0 left-0 w-1/2 animate-shine bg-linear-to-r from-transparent via-white/40 to-transparent" aria-hidden />
                )}
                <span className="text-3xl sm:text-4xl">{medal}</span>
                <span className="font-display text-5xl font-bold">{rank}</span>
              </div>
            </div>
          );
        })}
      </div>
      {all && rest.length > 0 && (
        <ol className="flex w-full max-w-2xl flex-wrap justify-center gap-2">
          {rest.map((r, i) => (
            <li
              key={r.id}
              className={`flex animate-rise items-center gap-2 rounded-full py-1 pr-3 pl-1 ${r.id === highlightId ? "bg-frame text-ink" : "bg-veil/10"}`}
              style={{ animationDelay: `${1200 + i * 120}ms` }}
            >
              <span className="w-6 text-center font-display font-bold">{r.rank}</span>
              <Avatar id={r.emoji} size={30} />
              <span className="font-bold">{r.name}</span>
              <span className="text-sm text-cream/70 tabular-nums">{formatNumber(r.score)}</span>
            </li>
          ))}
        </ol>
      )}
    </div>
  );
}
