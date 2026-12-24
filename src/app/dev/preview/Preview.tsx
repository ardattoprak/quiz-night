"use client";

import { useMemo, useState, useSyncExternalStore } from "react";
import type { SupabaseClient } from "@supabase/supabase-js";
import type { Answer, Game, Player, PublicQuestion, Question, Team } from "@/core/types";
import { useTick } from "@/lib/game-hooks";
import { BoardScreen, FinalScreen, Lobby, QuestionScreen, RevealScreen, TopBar } from "@/components/player/PlayerGame";
import { WithWindows } from "@/components/game/PlayerWindows";
import { AnswerPanel, Controls, MiniBoard, NextPreview, QuestionPanel } from "@/components/admin/HostConsole";

const fakeClient = { rpc: async () => ({ data: null, error: null }) } as unknown as SupabaseClient;
const now = () => Date.now();

const player = (id: string, nickname: string, avatar: string, team_id: string | null, score: number): Player => ({
  id, game_id: "g", user_id: id, nickname, avatar, team_id, score, is_kicked: false, joined_at: "",
});

const TEAMS: Team[] = [
  { id: "t1", game_id: "g", name: "Night Owls", color: "#8E44AD", emoji: "🦉", score: 2310, created_at: "" },
  { id: "t2", game_id: "g", name: "Quick Foxes", color: "#E9762B", emoji: "🦊", score: 1980, created_at: "" },
];

const PLAYERS = [
  player("mia", "Mia", "fox", "t1", 2740),
  player("noah", "Noah", "penguin", "t1", 1880),
  player("leo", "Leo", "lion", "t2", 2950),
  player("ada", "Ada", "owl", "t2", 1610),
  player("sam", "Sam", "panda", "t1", 2310),
  player("ivy", "Ivy", "rabbit", "t2", 1200),
];

// Six more, to see the screens with a full house.
const CROWD = [
  ...PLAYERS,
  ...["cat", "koala", "frog", "tiger", "duck", "bear"].map((avatar, i) => player(avatar, ["Max", "Zoe", "Captain Quiz", "Finn", "Lily", "Theo"][i], avatar, i % 2 ? "t1" : "t2", 900 - i * 90)),
];

const QUESTION: PublicQuestion = {
  id: "q3",
  index: 2,
  total: 20,
  text: "Whose shadow is this?",
  media_type: "image_url",
  media_url: "/samples/shadow.svg",
  youtube_id: null,
  youtube_start: null,
  youtube_end: null,
  media_duration_sec: null,
  time_limit_sec: 20,
  options: ["Baykuş", "Kedi", "Tilki", "Tavşan"],
  options_en: ["Owl", "Cat", "Fox", "Rabbit"],
};

// YouTube's own IFrame API sample clip, which allows embedding.
const VIDEO_QUESTION: PublicQuestion = {
  ...QUESTION,
  media_type: "youtube",
  media_url: null,
  youtube_id: "M7lc1UVf-VE",
  youtube_start: 0,
  youtube_end: 11,
  media_duration_sec: 11,
};

const FULL_QUESTION: Question = {
  ...QUESTION,
  quiz_id: "quiz",
  position: 2,
  storage_path: null,
  correct_index: 0,
  host_note: "Let them argue about the ears, then open the curtain.",
  created_at: "",
  updated_at: "",
  reveal_media_type: "image_url",
  reveal_media_url: "/samples/shadow-answer.svg",
  reveal_storage_path: null,
  reveal_youtube_id: null,
  reveal_youtube_start: null,
  reveal_youtube_end: null,
  reveal_media_duration_sec: null,
};

const NEXT: Question = { ...FULL_QUESTION, id: "q4", text: "How many hearts does an octopus have?", options: ["3", "1", "2", "8"], host_note: "" };

const REVEAL = {
  question_id: "q3",
  correct_index: 0,
  counts: [3, 1, 1, 0],
  results: {
    mia: { o: 0, c: true, p: 912, ms: 3500 },
    noah: { o: 0, c: true, p: 780, ms: 8800 },
    leo: { o: 0, c: true, p: 980, ms: 800 },
    ada: { o: 2, c: false, p: 0, ms: 6000 },
    sam: { o: 1, c: false, p: 0, ms: 4100 },
  },
  totals: Object.fromEntries(PLAYERS.map((p) => [p.id, p.score])),
  team_points: { t1: 564, t2: 327 },
  team_totals: { t1: 2310, t2: 1980 },
  proof: { media_type: "image_url" as const, media_url: "/samples/shadow-answer.svg", youtube_id: null, youtube_start: null, youtube_end: null, media_duration_sec: null },
};

function makeGame(phase: Game["phase"], opts: { startIn?: number; openIn?: number; closeIn?: number; reveal?: boolean; proof?: boolean; mode?: Game["mode"]; question?: PublicQuestion } = {}): Game {
  const t = Date.now();
  return {
    id: "g", quiz_id: "quiz", host_id: "h", pin: "482913", title: "Friday quiz", mode: opts.mode ?? "team", phase,
    question_ids: Array.from({ length: 20 }, (_, i) => `q${i + 1}`), current_index: 2, current_question_id: "q3",
    starts_at: new Date(t + (opts.startIn ?? -3000)).toISOString(),
    answers_open_at: new Date(t + (opts.openIn ?? -3000)).toISOString(),
    answers_close_at: new Date(t + (opts.closeIn ?? 14_000)).toISOString(),
    current_question: opts.question ?? QUESTION, next_media: null, reveal: opts.reveal ? REVEAL : null, answered_count: 4, answered_by: ["noah", "leo", "ada", "sam"], music_url: null,
    proof_started_at: opts.proof ? new Date(t - 1000).toISOString() : null,
    created_at: "", updated_at: "",
  };
}

const ANSWERS: Answer[] = Object.entries(REVEAL.results).map(([player_id, r]) => ({
  id: player_id, game_id: "g", question_id: "q3", player_id, option_index: r.o, answered_at: "", response_ms: r.ms, is_correct: r.c, points: r.p,
}));

const SCREENS = {
  lobby: "Player · lobby",
  countdown: "Player · get ready",
  question: "Player · question",
  video: "Player · video first",
  correct: "Player · correct",
  wrong: "Player · wrong",
  proof: "Player · proof",
  proofVideo: "Player · video proof",
  board: "Player · scores",
  podium: "Player · podium",
  host: "Host · question",
  hostVideo: "Host · video",
  hostCountdown: "Host · get ready",
  hostReveal: "Host · answer",
} as const;

type Screen = keyof typeof SCREENS;

// The mock timestamps depend on the clock, so render only in the browser.
export function Preview() {
  const browser = useSyncExternalStore(
    () => () => {},
    () => true,
    () => false,
  );
  return browser ? <PreviewScreens /> : null;
}

function PreviewScreens() {
  const [screen, setScreen] = useState<Screen>("question");
  const [stamp, setStamp] = useState(0);
  // Which run of the question the previewed player has answered: lights their window, as in a real game.
  const [answeredAt, setAnsweredAt] = useState(-1);
  const [crowd, setCrowd] = useState(false);
  const players = crowd ? CROWD : PLAYERS;
  useTick(100);

  const game = useMemo(() => {
    void stamp;
    switch (screen) {
      case "lobby": return makeGame("lobby");
      case "countdown": return makeGame("question", { startIn: 4000, openIn: 4000, closeIn: 24_000 });
      case "video": case "hostVideo": return makeGame("question", { startIn: -500, openIn: 10_500, closeIn: 30_500, question: VIDEO_QUESTION });
      case "question": case "host": case "hostCountdown": return makeGame("question");
      case "correct": case "wrong": case "hostReveal": return makeGame("reveal", { reveal: true });
      case "proof": return makeGame("reveal", { reveal: true, proof: true });
      case "proofVideo": {
        const game = makeGame("reveal", { reveal: true, proof: true });
        return { ...game, reveal: { ...game.reveal!, proof: VIDEO_QUESTION } };
      }
      case "board": return makeGame("leaderboard", { reveal: true });
      case "podium": return makeGame("podium", { reveal: true });
    }
  }, [screen, stamp]);

  const answerClient = { rpc: async () => { setAnsweredAt(stamp); return { data: null, error: null }; } } as unknown as SupabaseClient;
  const me = screen === "wrong" ? PLAYERS[4] : PLAYERS[0];
  const team = TEAMS.find((t) => t.id === me.team_id) ?? null;
  const host = screen === "host" || screen === "hostVideo" || screen === "hostCountdown" || screen === "hostReveal";

  return (
    <div className="flex min-h-dvh flex-col">
      <nav className="flex flex-wrap gap-1 border-b border-veil/10 bg-black/40 p-2 text-sm">
        {(Object.keys(SCREENS) as Screen[]).map((s) => (
          <button
            key={s}
            type="button"
            onClick={() => {
              setScreen(s);
              setStamp((n) => n + 1);
            }}
            className={`rounded-full px-3 py-1 ${s === screen ? "bg-frame text-ink" : "bg-veil/10"}`}
          >
            {SCREENS[s]}
          </button>
        ))}
        <button type="button" onClick={() => setCrowd((c) => !c)} aria-pressed={crowd} className={`rounded-full px-3 py-1 ${crowd ? "bg-frame text-ink" : "bg-veil/10"}`}>
          12 players
        </button>
      </nav>

      {host ? (
        <main className="mx-auto grid w-full max-w-[1600px] gap-4 p-4 xl:grid-cols-[1fr_380px]">
          <QuestionPanel key={stamp} game={game} question={screen === "hostVideo" ? { ...FULL_QUESTION, ...VIDEO_QUESTION } : FULL_QUESTION} stage={screen === "host" ? "answering" : screen === "hostVideo" ? "media" : screen === "hostCountdown" ? "countdown" : null} msLeft={screen === "hostCountdown" ? 3_000 : 14_000} fraction={0.7} now={now} answers={ANSWERS} />
          <aside className="flex flex-col gap-4">
            <Controls
              busy={false}
              now={now}
              back={{ label: screen === "hostReveal" ? "↩ Take the answer back" : "↩ Cancel this question", run: async () => {}, variant: "ghost" }}
              pilot={{ auto: true, setAuto: () => {}, step: { key: "preview", at: Date.parse(game.answers_close_at!) + 2000, label: screen === "hostReveal" ? "Scores" : "Correct answer", fn: "" } }}
              actions={
                screen === "host"
                  ? [{ label: "End the time ⏹", run: async () => {}, variant: "danger" }, { label: "Show the correct answer", run: async () => {}, variant: "ghost" }]
                  : [{ label: "Show the scores", run: async () => {} }, { label: "Next question →", run: async () => {}, variant: "ghost" }]
              }
            />
            <AnswerPanel game={game} players={players} answers={ANSWERS} />
            <MiniBoard game={game} players={players} teams={TEAMS} />
            <NextPreview question={NEXT} index={3} />
          </aside>
        </main>
      ) : (
        <>
          <TopBar game={game} self={me} team={team} />
          <WithWindows key={stamp} game={answeredAt === stamp ? { ...game, answered_by: [...(game.answered_by ?? []), me.id] } : game} players={players} teams={TEAMS} selfId={me.id} show={game.phase === "question" || game.phase === "reveal"}>
            {screen === "lobby" && <Lobby client={fakeClient} game={game} self={me} players={players} teams={TEAMS} />}
            {(screen === "countdown" || screen === "question" || screen === "video") && (
              <QuestionScreen client={answerClient} game={answeredAt === stamp ? { ...game, answered_count: 5, answered_by: [...(game.answered_by ?? []), me.id] } : game} now={now} self={me} players={players} teams={TEAMS} />
            )}
            {(screen === "correct" || screen === "wrong" || screen === "proof" || screen === "proofVideo") && <RevealScreen game={game} self={me} players={players} teams={TEAMS} now={now} />}
            {screen === "board" && <BoardScreen game={game} self={me} players={players} teams={TEAMS} />}
            {screen === "podium" && <FinalScreen game={game} self={me} players={players} teams={TEAMS} />}
          </WithWindows>
        </>
      )}
    </div>
  );
}
