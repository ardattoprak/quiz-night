"use client";

import { useCallback, useEffect, useRef, useState } from "react";
import type { SupabaseClient } from "@supabase/supabase-js";
import { measureOffset } from "@/core/clock";
import type { Answer, Game, Player, Team } from "@/core/types";

/** Server time in ms, corrected for this device's clock. */
export function useServerClock(client: SupabaseClient | null) {
  const offset = useRef(0);
  const [ready, setReady] = useState(false);

  useEffect(() => {
    if (!client) return;
    let cancelled = false;
    const sync = async () => {
      try {
        const o = await measureOffset(async () => {
          const { data, error } = await client.rpc("server_now");
          if (error) throw error;
          return Date.parse(data as string);
        });
        if (!cancelled) {
          offset.current = o;
          setReady(true);
        }
      } catch {
        // Keep the last offset; the next sync tries again.
      }
    };
    sync();
    const id = setInterval(sync, 60_000);
    return () => {
      cancelled = true;
      clearInterval(id);
    };
  }, [client]);

  const now = useCallback(() => Date.now() + offset.current, []);
  return { now, ready };
}

/** Re-renders every `ms` milliseconds while `active`. */
export function useTick(ms = 100, active = true) {
  const [, setN] = useState(0);
  useEffect(() => {
    if (!active) return;
    const id = setInterval(() => setN((n) => n + 1), ms);
    return () => clearInterval(id);
  }, [ms, active]);
}

/** Realtime and REST may write the same moment with different digits. */
const sameTime = (a?: string | null, b?: string | null) => (a ? Date.parse(a) : 0) === (b ? Date.parse(b) : 0);

function upsertById<T extends { id: string }>(list: T[], row: T): T[] {
  const i = list.findIndex((x) => x.id === row.id);
  if (i === -1) return [...list, row];
  const next = list.slice();
  next[i] = { ...next[i], ...row };
  return next;
}

/**
 * Live game row, players and teams. Realtime events carry small changes;
 * whenever the phase or question changes the row is read again, so large
 * fields (the question, the reveal) always come from a fresh read.
 */
export function useGameState(client: SupabaseClient | null, gameId: string | null) {
  const [game, setGame] = useState<Game | null>(null);
  const [players, setPlayers] = useState<Player[]>([]);
  const [teams, setTeams] = useState<Team[]>([]);
  const [error, setError] = useState<string | null>(null);
  const [connected, setConnected] = useState(false);
  const fetchSeq = useRef(0);
  const gameRef = useRef<Game | null>(null);
  useEffect(() => {
    gameRef.current = game;
  }, [game]);

  const fetchGame = useCallback(async () => {
    if (!client || !gameId) return;
    const seq = ++fetchSeq.current;
    const { data, error } = await client.from("games").select("*").eq("id", gameId).maybeSingle();
    if (seq !== fetchSeq.current) return;
    if (error) setError(error.message);
    else if (!data) setError("GAME_NOT_FOUND");
    else setGame(data as Game);
  }, [client, gameId]);

  const fetchRoster = useCallback(async () => {
    if (!client || !gameId) return;
    const [p, t] = await Promise.all([
      client.from("players").select("*").eq("game_id", gameId).order("joined_at"),
      client.from("teams").select("*").eq("game_id", gameId).order("created_at"),
    ]);
    if (p.data) setPlayers(p.data as Player[]);
    if (t.data) setTeams(t.data as Team[]);
  }, [client, gameId]);

  /** Asks only when the row last changed, and reads it again if that is news. */
  const pollGame = useCallback(async () => {
    if (!client || !gameId) return;
    const { data } = await client.from("games").select("updated_at").eq("id", gameId).maybeSingle();
    if (data && data.updated_at !== gameRef.current?.updated_at) await fetchGame();
  }, [client, gameId, fetchGame]);

  const refetch = useCallback(async () => {
    await Promise.all([fetchGame(), fetchRoster()]);
  }, [fetchGame, fetchRoster]);

  useEffect(() => {
    if (!client || !gameId) return;
    const first = setTimeout(refetch, 0);
    const channel = client
      .channel(`game-${gameId}-${Math.random().toString(36).slice(2)}`)
      .on("postgres_changes", { event: "UPDATE", schema: "public", table: "games", filter: `id=eq.${gameId}` }, (payload) => {
        const n = payload.new as Partial<Game>;
        const prev = gameRef.current;
        if (
          !prev ||
          n.phase !== prev.phase ||
          n.current_question_id !== prev.current_question_id ||
          !sameTime(n.starts_at, prev.starts_at) || // the same question, started again
          n.mode !== prev.mode
        ) {
          fetchGame();
          return;
        }
        setGame({
          ...prev,
          answered_count: n.answered_count ?? prev.answered_count,
          answered_by: n.answered_by ?? prev.answered_by,
          answers_open_at: n.answers_open_at ?? prev.answers_open_at,
          answers_close_at: n.answers_close_at ?? prev.answers_close_at,
          proof_started_at: n.proof_started_at !== undefined ? n.proof_started_at : prev.proof_started_at,
        });
      })
      .on("postgres_changes", { event: "*", schema: "public", table: "players", filter: `game_id=eq.${gameId}` }, (payload) => {
        if (payload.eventType === "DELETE") {
          setPlayers((list) => list.filter((p) => p.id !== (payload.old as Player).id));
        } else {
          setPlayers((list) => upsertById(list, payload.new as Player));
        }
      })
      .on("postgres_changes", { event: "*", schema: "public", table: "teams", filter: `game_id=eq.${gameId}` }, (payload) => {
        if (payload.eventType === "DELETE") {
          setTeams((list) => list.filter((t) => t.id !== (payload.old as Team).id));
        } else {
          setTeams((list) => upsertById(list, payload.new as Team));
        }
      })
      .subscribe((status) => {
        setConnected(status === "SUBSCRIBED");
        // Catch up on anything missed while (re)connecting.
        if (status === "SUBSCRIBED") refetch();
      });

    // Safety net for dropped events.
    const poll = setInterval(pollGame, 5000);
    const onVisible = () => document.visibilityState === "visible" && refetch();
    document.addEventListener("visibilitychange", onVisible);
    return () => {
      clearTimeout(first);
      clearInterval(poll);
      document.removeEventListener("visibilitychange", onVisible);
      client.removeChannel(channel);
    };
  }, [client, gameId, fetchGame, pollGame, refetch]);

  return { game, setGame, players, teams, error, connected, refetch };
}

/** The host's live view of answers to the current question. */
export function useHostAnswers(client: SupabaseClient | null, gameId: string | null, questionId: string | null) {
  // Kept with the question they belong to, so a new question starts empty.
  const [state, setState] = useState<{ questionId: string | null; answers: Answer[] }>({ questionId: null, answers: [] });

  useEffect(() => {
    if (!client || !gameId || !questionId) return;
    let cancelled = false;
    const load = () =>
      client
        .from("answers")
        .select("*")
        .eq("game_id", gameId)
        .eq("question_id", questionId)
        .then(({ data }) => {
          if (!cancelled && data) setState({ questionId, answers: data as Answer[] });
        });
    const channel = client
      .channel(`answers-${gameId}-${Math.random().toString(36).slice(2)}`)
      .on("postgres_changes", { event: "INSERT", schema: "public", table: "answers", filter: `game_id=eq.${gameId}` }, (payload) => {
        const a = payload.new as Answer;
        if (a.question_id !== questionId) return;
        setState((s) => ({ questionId, answers: upsertById(s.questionId === questionId ? s.answers : [], a) }));
      })
      .subscribe((status) => status === "SUBSCRIBED" && load());
    return () => {
      cancelled = true;
      client.removeChannel(channel);
    };
  }, [client, gameId, questionId]);

  return state.questionId === questionId ? state.answers : [];
}
