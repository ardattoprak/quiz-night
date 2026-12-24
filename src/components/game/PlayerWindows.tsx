"use client";

import type { ReactNode } from "react";
import type { Game, Player, Team } from "@/core/types";
import { Avatar, Hint, ShapeIcon, optionStyle } from "@/components/ui";
import { useSay } from "@/lib/lang";
import { formatNumber } from "@/core/i18n";

/** Six windows fit on each side of the question; with more players they all go under it. */
const PER_SIDE = 6;

interface Props {
  game: Game;
  /** Everyone still in the game. */
  players: Player[];
  teams: Team[];
  selfId: string;
}

const fitsBeside = (players: Player[]) => players.length > 1 && players.length <= PER_SIDE * 2;

/**
 * The question with the players' windows on both sides, like a building with
 * everyone at home. Only wide screens have room for that; elsewhere the screens
 * put <WindowStrip> below their own content.
 */
export function WithWindows({ children, show, ...props }: Props & { children: ReactNode; show: boolean }) {
  const beside = show && fitsBeside(props.players);
  const side = (n: number) => props.players.filter((_, i) => i % 2 === n);
  return (
    <div className={`flex flex-1 flex-col overflow-x-clip xl:grid xl:grid-cols-[minmax(0,1fr)_minmax(0,64rem)_minmax(0,1fr)] ${show ? "with-windows" : ""}`}>
      {beside && <Wall {...props} players={side(0)} total={props.players.length} className="justify-self-end" />}
      <main className="mx-auto flex w-full max-w-5xl flex-1 flex-col p-3 sm:p-5 xl:col-start-2 xl:row-start-1">{children}</main>
      {beside && <Wall {...props} players={side(1)} total={props.players.length} className="col-start-3 row-start-1 justify-self-start" />}
    </div>
  );
}

function Wall({ players, total, className, ...props }: Props & { total: number; className: string }) {
  const say = useSay();
  const rows = Math.ceil(total / 2);
  return (
    <ul
      aria-label={say("Players' windows")}
      className={`building sticky top-4 mt-5 hidden w-28 flex-col gap-2.5 self-start p-2.5 pt-5 min-[1400px]:w-36 min-[1600px]:w-44 xl:flex ${className}`}
      // Tall enough to look into, short enough that every window stays on the screen.
      style={{ "--pane": `clamp(46px, (100dvh - 170px) / ${rows} - 40px, 112px)` } as React.CSSProperties}
    >
      {players.map((p) => (
        <Window key={p.id} player={p} {...props} />
      ))}
    </ul>
  );
}

/** The same windows in rows, for phones and narrower screens. */
export function WindowStrip({ title, ...props }: Props & { title?: string }) {
  const say = useSay();
  if (props.players.length < 2) return null;
  return (
    <section className={`flex flex-col items-center gap-3 ${fitsBeside(props.players) ? "xl:hidden" : ""}`}>
      {title && <Hint>{title}</Hint>}
      <ul
        aria-label={say("Players' windows")}
        className="building flex max-w-3xl flex-wrap justify-center gap-x-1.5 gap-y-3 p-2 pt-5 [--pane:46px] sm:gap-x-2.5 sm:px-4 sm:[--pane:60px]"
      >
        {props.players.map((p) => (
          <Window key={p.id} player={p} {...props} className="w-13 sm:w-18" />
        ))}
      </ul>
    </section>
  );
}

function Window({ player, game, teams, selfId, className = "" }: Omit<Props, "players"> & { player: Player; className?: string }) {
  const say = useSay();
  const revealed = game.phase === "reveal" && game.reveal;
  const result = revealed ? revealed.results[player.id] : undefined;
  // Missing until the database lists who has answered: then every light stays on.
  const answered = revealed ? Boolean(result) : (game.answered_by?.includes(player.id) ?? true);
  const mine = player.id === selfId;
  const team = game.mode === "team" ? teams.find((t) => t.id === player.team_id) : null;
  const option = result ? optionStyle(result.o) : null;
  const state = result
    ? `${option!.label}, ${result.c ? say("correct, {n} points", { n: result.p }) : say("wrong")}`
    : revealed
      ? say("did not answer")
      : answered
        ? say("has answered")
        : say("thinking");

  return (
    <li className={`relative flex flex-col ${className}`} aria-label={`${player.nickname}: ${state}`}>
      <span
        className={`window-pane ${answered ? "" : "is-dark"} ${result?.c ? "is-right" : ""}`}
        style={option ? { backgroundColor: option.color } : undefined}
      >
        <Avatar id={player.avatar} size="calc(var(--pane) * 0.86)" className={result && !result.c ? "translate-y-[12%] -rotate-12 saturate-50" : ""} />
        {option && <ShapeIcon shape={option.shape} className="absolute right-1 bottom-1 h-3 w-3 text-white drop-shadow sm:h-4 sm:w-4" />}
        {revealed && !result && <span className="absolute top-0.5 right-1 text-sm">💤</span>}
      </span>
      <span
        className={`relative -mx-1 flex h-6 items-center justify-center gap-1 rounded-b-md px-1 text-[11px] font-extrabold sm:text-xs ${mine ? "bg-frame text-ink" : "bg-[#ece1fb] text-ink"}`}
      >
        {team && <span className="h-2 w-2 shrink-0 rounded-full" style={{ backgroundColor: team.color }} />}
        <span className="truncate">{player.nickname}</span>
      </span>
      {result?.c && (
        <span className="absolute -top-2.5 left-1/2 z-10 -translate-x-1/2">
          <span className="block animate-float-up rounded-md bg-white px-1.5 font-display text-sm leading-5 font-bold text-[#1c7434] shadow-md sm:text-base">
            +{formatNumber(result.p)}
          </span>
        </span>
      )}
    </li>
  );
}
