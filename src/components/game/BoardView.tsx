"use client";

import { useMemo } from "react";
import type { Game, Player, Team } from "@/core/types";
import { playerRows, teamRows } from "@/lib/boards";
import { DottedTitle } from "@/components/ui";
import { Leaderboard } from "./Leaderboard";
import { useSay } from "@/lib/lang";

/** The full-screen standings after a question, on players' screens and the host's. */
export function BoardView({
  game,
  players,
  teams,
  highlightId = null,
  teamHighlightId = null,
}: {
  game: Game;
  players: Player[];
  teams: Team[];
  highlightId?: string | null;
  teamHighlightId?: string | null;
}) {
  const say = useSay();
  const rows = useMemo(() => playerRows(game, players), [game, players]);
  const tRows = useMemo(() => teamRows(game, teams), [game, teams]);
  const q = game.current_question;
  return (
    <div className="flex w-full flex-col gap-6">
      <header className="flex animate-pop flex-col items-center gap-1 text-center">
        <DottedTitle text={say("Scores")} className="text-[min(3rem,8.5vw)] sm:text-6xl" />
        {q && (
          <p className="font-display text-lg tracking-widest text-cream/70 uppercase">
            {say("After question {n} · {rest}", {
              n: q.index + 1,
              rest: q.total - q.index - 1 > 0 ? say("{n} to go", { n: q.total - q.index - 1 }) : say("that was the last one"),
            })}
          </p>
        )}
      </header>
      {game.mode === "team" && (
        <section>
          <h2 className="mb-2 font-display text-xl font-bold uppercase">{say("Teams")}</h2>
          <Leaderboard rows={tRows} highlightId={teamHighlightId} max={6} size="lg" />
        </section>
      )}
      <section>
        {game.mode === "team" && <h2 className="mb-2 font-display text-xl font-bold uppercase">{say("Players")}</h2>}
        <Leaderboard rows={rows} highlightId={highlightId} max={game.mode === "team" ? 5 : 8} size="lg" />
      </section>
    </div>
  );
}
