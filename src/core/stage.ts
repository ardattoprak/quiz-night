import type { Game } from "./types";

// While a game is in its "question" phase, what players see is decided by
// the server timestamps alone, so nothing has to be written to move from
// "get ready" to the video to the answer window.
export type QuestionStage = "countdown" | "media" | "answering" | "closed";

export interface StageInfo {
  stage: QuestionStage;
  /** Milliseconds until the next boundary (0 once closed). */
  msLeft: number;
  /** Share of the answer window still left, 1 → 0. */
  fractionLeft: number;
}

type Timestamps = Pick<Game, "starts_at" | "answers_open_at" | "answers_close_at">;

export function questionStage(game: Timestamps, serverNowMs: number): StageInfo {
  const start = Date.parse(game.starts_at ?? "");
  const open = Date.parse(game.answers_open_at ?? "");
  const close = Date.parse(game.answers_close_at ?? "");
  if ([start, open, close].some(Number.isNaN)) {
    return { stage: "closed", msLeft: 0, fractionLeft: 0 };
  }
  if (serverNowMs >= close) return { stage: "closed", msLeft: 0, fractionLeft: 0 };
  if (serverNowMs < start) return { stage: "countdown", msLeft: start - serverNowMs, fractionLeft: 1 };
  if (serverNowMs < open) return { stage: "media", msLeft: open - serverNowMs, fractionLeft: 1 };
  const window = Math.max(close - open, 1);
  return { stage: "answering", msLeft: close - serverNowMs, fractionLeft: (close - serverNowMs) / window };
}

/** Whether the game has left the screen it was on. Only the host's steps do that. */
export function hasMoved(from: Pick<Game, "phase" | "current_index" | "proof_started_at">, to: typeof from): boolean {
  return from.phase !== to.phase || from.current_index !== to.current_index || (from.proof_started_at ?? null) !== (to.proof_started_at ?? null);
}
