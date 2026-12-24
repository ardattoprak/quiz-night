import { standings } from "@/core/ranking";
import type { Game, Player, Team } from "@/core/types";
import type { BoardRow } from "@/components/game/Leaderboard";

/** Player standings; after a reveal its totals win over possibly stale rows. */
export function playerRows(game: Game, players: Player[]): BoardRow[] {
  const active = players.filter((p) => !p.is_kicked);
  const byId = new Map(active.map((p) => [p.id, p]));
  const totals = game.reveal?.totals;
  const gained = game.reveal
    ? Object.fromEntries(Object.entries(game.reveal.results).map(([id, r]) => [id, r.p]))
    : undefined;
  return standings(
    active.map((p) => ({ id: p.id, name: p.nickname, score: totals?.[p.id] ?? p.score })),
    gained,
  ).map((s) => ({ ...s, emoji: byId.get(s.id)!.avatar }));
}

export function teamRows(game: Game, teams: Team[]): BoardRow[] {
  const byId = new Map(teams.map((t) => [t.id, t]));
  const totals = game.reveal?.team_totals;
  return standings(
    teams.map((t) => ({ id: t.id, name: t.name, score: totals?.[t.id] ?? t.score })),
    game.reveal?.team_points ?? undefined,
  ).map((s) => ({ ...s, emoji: byId.get(s.id)!.emoji, color: byId.get(s.id)!.color }));
}
