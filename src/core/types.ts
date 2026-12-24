// Row and payload shapes shared by every client (web today, mobile later).
// They mirror supabase/migrations; keep the two in step.

export type MediaType = "none" | "image_upload" | "image_url" | "video_upload" | "youtube";
export type GameMode = "individual" | "team";
export type GamePhase = "lobby" | "question" | "reveal" | "leaderboard" | "podium" | "ended";

export interface Quiz {
  id: string;
  owner_id: string;
  title: string;
  description: string;
  music_url: string | null;
  created_at: string;
  updated_at: string;
}

export interface MediaRef {
  media_type: MediaType;
  media_url: string | null;
  youtube_id: string | null;
  youtube_start: number | null;
  youtube_end: number | null;
}

/** A proof clip shown after the answer: the scene that settles it. */
export interface ProofMedia extends MediaRef {
  media_duration_sec: number | null;
}

export interface Question extends MediaRef {
  id: string;
  quiz_id: string;
  position: number;
  text: string;
  storage_path: string | null;
  media_duration_sec: number | null;
  time_limit_sec: number;
  options: string[];
  /** English option texts, same order as `options`; empty ones fall back to Turkish. */
  options_en: string[] | null;
  reveal_media_type: MediaType;
  reveal_media_url: string | null;
  reveal_storage_path: string | null;
  reveal_youtube_id: string | null;
  reveal_youtube_start: number | null;
  reveal_youtube_end: number | null;
  reveal_media_duration_sec: number | null;
  correct_index: number;
  host_note: string;
  created_at: string;
  updated_at: string;
}

/** The copy of a question players see. It never carries the correct answer. */
export interface PublicQuestion extends MediaRef {
  id: string;
  index: number;
  total: number;
  text: string;
  media_duration_sec: number | null;
  time_limit_sec: number;
  options: string[];
  options_en: string[] | null;
}

/** One player's answer to the revealed question: option, correct, points, ms. */
export interface PlayerResult {
  o: number;
  c: boolean;
  p: number;
  ms: number;
}

export interface Reveal {
  question_id: string;
  correct_index: number;
  counts: number[];
  results: Record<string, PlayerResult>;
  /** Player id -> score after this question. */
  totals: Record<string, number>;
  team_points: Record<string, number> | null;
  team_totals: Record<string, number> | null;
  proof: ProofMedia | null;
}

export interface Game {
  id: string;
  quiz_id: string;
  host_id: string;
  pin: string;
  title: string;
  mode: GameMode;
  phase: GamePhase;
  question_ids: string[];
  current_index: number;
  current_question_id: string | null;
  starts_at: string | null;
  answers_open_at: string | null;
  answers_close_at: string | null;
  current_question: PublicQuestion | null;
  next_media: MediaRef | null;
  reveal: Reveal | null;
  /** Server time the proof clip starts on every screen; null when not playing. */
  proof_started_at: string | null;
  answered_count: number;
  /** Ids of the players who have answered; missing on a database without the 0010 migration. */
  answered_by?: string[];
  music_url: string | null;
  created_at: string;
  updated_at: string;
}

export interface Team {
  id: string;
  game_id: string;
  name: string;
  color: string;
  emoji: string;
  score: number;
  created_at: string;
}

export interface Player {
  id: string;
  game_id: string;
  user_id: string;
  nickname: string;
  avatar: string;
  team_id: string | null;
  score: number;
  is_kicked: boolean;
  joined_at: string;
}

export interface Answer {
  id: string;
  game_id: string;
  question_id: string;
  player_id: string;
  option_index: number;
  answered_at: string;
  response_ms: number;
  is_correct: boolean;
  points: number;
}

/** A media type can be picked before its file or link is added; until then there is nothing to show. */
export const hasMedia = (m: Pick<MediaRef, "media_type" | "media_url" | "youtube_id">) =>
  m.media_type === "youtube" ? Boolean(m.youtube_id) : m.media_type !== "none" && Boolean(m.media_url);

/** The proof scene of the question on screen; null when it has none, or only an empty one. */
export const proofOf = (game: Pick<Game, "reveal">): ProofMedia | null => {
  const proof = game.reveal?.proof;
  return proof && hasMedia(proof) ? proof : null;
};

/** Whether a question has a proof scene that can be played. */
export const hasProof = (q: Pick<Question, "reveal_media_type" | "reveal_media_url" | "reveal_youtube_id">) =>
  hasMedia({ media_type: q.reveal_media_type, media_url: q.reveal_media_url, youtube_id: q.reveal_youtube_id });

export const isVideo = (m: Pick<MediaRef, "media_type">) =>
  m.media_type === "video_upload" || m.media_type === "youtube";

export const isImage = (m: Pick<MediaRef, "media_type">) =>
  m.media_type === "image_upload" || m.media_type === "image_url";

export type Lang = "tr" | "en";

/** Option texts in the player's language; a missing English text falls back to Turkish. */
export function localizedOptions(options: string[], optionsEn: string[] | null | undefined, lang: Lang): string[] {
  if (lang === "tr" || !optionsEn) return options;
  return options.map((tr, i) => optionsEn[i]?.trim() || tr);
}
