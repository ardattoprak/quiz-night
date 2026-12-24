"use client";

import { useEffect, useMemo, useRef, useState } from "react";
import type { SupabaseClient } from "@supabase/supabase-js";
import { errorCode, errorMessage } from "@/core/errors";
import { questionStage, type QuestionStage } from "@/core/stage";
import { isVideo, localizedOptions, proofOf, type Game, type Player, type Team } from "@/core/types";
import { formatNumber, translate, type Lang } from "@/core/i18n";
import { useLang, useSay } from "@/lib/lang";
import { stickerFor, useLibrary } from "@/lib/library";
import { playerRows, teamRows } from "@/lib/boards";
import { useGameState, useServerClock, useTick } from "@/lib/game-hooks";
import { rpc } from "@/lib/supabase";
import { duckMusic, sfx, startMusic, stopMusic } from "@/lib/sound";
import { Avatar, DottedTitle, Hint, LangButton, LangToggle, Notice, SoundButton, Spinner, ThemeToggle, TimerRing } from "@/components/ui";
import { MediaPreloader, QuestionMedia } from "@/components/game/QuestionMedia";
import { OptionGrid } from "@/components/game/OptionGrid";
import { BoardView } from "@/components/game/BoardView";
import { Podium } from "@/components/game/Podium";
import { WindowStrip, WithWindows } from "@/components/game/PlayerWindows";
import { FeedbackButton, openFeedback } from "@/components/FeedbackButton";

const PICKS_KEY = "qn-picks";

function loadPicks(): Record<string, number> {
  try {
    return JSON.parse(sessionStorage.getItem(PICKS_KEY) ?? "{}");
  } catch {
    return {};
  }
}

export function PlayerGame({ client, gameId, me }: { client: SupabaseClient; gameId: string; me: Player }) {
  const say = useSay();
  const { game, players, teams, error } = useGameState(client, gameId);
  const { now } = useServerClock(client);
  const inQuestion = game?.phase === "question";
  useTick(100, inQuestion || Boolean(game?.proof_started_at));

  const self = players.find((p) => p.id === me.id) ?? me;
  const stage: QuestionStage | null = game && inQuestion ? questionStage(game, now()).stage : null;
  useSoundtrack(game, stage, self, now);

  if (error && !game) {
    return (
      <Shell>
        <Notice tone="error">{errorMessage(error)}</Notice>
      </Shell>
    );
  }
  if (!game) {
    return (
      <Shell>
        <Spinner label={say("Connecting…")} />
      </Shell>
    );
  }
  if (self.is_kicked) {
    return (
      <Shell>
        <Notice tone="error">{say("The host removed you from the game.")}</Notice>
      </Shell>
    );
  }

  const active = players.filter((p) => !p.is_kicked);
  const myTeam = teams.find((t) => t.id === self.team_id) ?? null;

  return (
    <div className="flex min-h-dvh flex-col">
      <TopBar game={game} self={self} team={myTeam} />
      <WithWindows game={game} players={active} teams={teams} selfId={self.id} show={inQuestion || game.phase === "reveal"}>
        {game.phase === "lobby" && <Lobby client={client} game={game} self={self} players={active} teams={teams} />}
        {game.phase === "question" && (
          <QuestionScreen key={`${game.current_question_id}@${game.starts_at}`} client={client} game={game} now={now} self={self} players={active} teams={teams} />
        )}
        {game.phase === "reveal" && <RevealScreen game={game} self={self} players={players} teams={teams} now={now} />}
        {game.phase === "leaderboard" && <BoardScreen game={game} self={self} players={players} teams={teams} />}
        {(game.phase === "podium" || game.phase === "ended") && (
          <FinalScreen game={game} self={self} players={players} teams={teams} />
        )}
      </WithWindows>
      {(game.phase === "reveal" || game.phase === "leaderboard" || game.phase === "lobby") && <MediaPreloader media={game.next_media} />}
      {/* Tucked away from the question to its answer: never hit by mistake, never over a window. */}
      <FeedbackButton gameId={game.id} nickname={self.nickname} hidden={inQuestion || game.phase === "reveal"} />
    </div>
  );
}

function Shell({ children }: { children: React.ReactNode }) {
  return <main className="mx-auto flex w-full max-w-lg flex-1 flex-col justify-center gap-4 p-6">{children}</main>;
}

export function TopBar({ game, self, team }: { game: Game; self: Player; team: Team | null }) {
  const score = game.reveal?.totals[self.id] ?? self.score;
  return (
    <header className="flex items-center gap-2 border-b border-veil/10 bg-door-950/60 px-4 py-2 backdrop-blur sm:gap-3">
      <Avatar id={self.avatar} size={38} />
      <div className="min-w-0 flex-1 leading-tight">
        <p className="truncate font-bold">{self.nickname}</p>
        {team && (
          <p className="flex items-center gap-1.5 truncate text-sm text-cream/75">
            <span className="h-2.5 w-2.5 shrink-0 rounded-full" style={{ backgroundColor: team.color }} aria-hidden />
            {team.emoji} {team.name}
          </p>
        )}
      </div>
      <span className="rounded-lg bg-veil/10 px-3 py-1 font-display text-xl font-bold tabular-nums">
        {formatNumber(score)}
      </span>
      <LangToggle className="max-sm:hidden" />
      <LangButton className="sm:hidden" />
      <ThemeToggle />
      <SoundButton />
    </header>
  );
}

/** True while a question video or a proof video is on screen and playing. */
function videoPlaying(game: Game | null, stage: QuestionStage | null, nowMs: number) {
  if (!game) return false;
  if (game.phase === "question") return stage === "media";
  const proof = proofOf(game);
  if (game.phase !== "reveal" || !game.proof_started_at || !proof || !isVideo(proof)) return false;
  const ends = Date.parse(game.proof_started_at) + (proof.media_duration_sec ?? 600) * 1000;
  return nowMs < ends + 500;
}

/**
 * Music plays quietly all game long (the quiz's own song once, then a
 * background track) and steps aside while a video plays; effects mark the
 * verdicts.
 */
function useSoundtrack(game: Game | null, stage: QuestionStage | null, self: Player, now: () => number) {
  const hasGame = Boolean(game);
  const musicUrl = game?.music_url ?? null;
  const video = videoPlaying(game, stage, now());

  useEffect(() => {
    if (hasGame) startMusic(musicUrl);
  }, [hasGame, musicUrl]);

  useEffect(() => duckMusic(video), [video]);

  const key = game ? `${game.phase}:${game.current_question_id}:${stage}` : "";
  const prevKey = useRef("");
  useEffect(() => {
    if (!game || key === prevKey.current) return;
    prevKey.current = key;
    if (game.phase === "question") {
      if (stage === "media") sfx.go();
      if (stage === "closed") sfx.timeUp();
    } else if (game.phase === "reveal") {
      if (game.reveal?.results[self.id]?.c) sfx.correct();
      else sfx.wrong();
    }
  }, [key, game, stage, self.id]);

  useEffect(
    () => () => {
      stopMusic();
      duckMusic(false);
    },
    [],
  );
}

export function Lobby({ client, game, self, players, teams }: { client: SupabaseClient; game: Game; self: Player; players: Player[]; teams: Team[] }) {
  const say = useSay();
  const [error, setError] = useState<string | null>(null);
  const choose = async (teamId: string) => {
    setError(null);
    try {
      await rpc(client, "set_my_team", { p_game_id: game.id, p_team_id: teamId });
      sfx.click();
    } catch (e) {
      setError(errorMessage(e));
    }
  };

  return (
    <div className="flex flex-1 flex-col items-center gap-6 py-6 text-center">
      {/* eslint-disable-next-line @next/next/no-img-element */}
      <img src="/theme/banner.svg" alt="" className="frame w-full max-w-3xl animate-rise object-cover" />
      <div className="-mt-16 flex animate-pop flex-col items-center">
        <Avatar id={self.avatar} size={112} className="border-4 shadow-2xl" />
        <h1 className="mt-2 font-display text-4xl font-bold uppercase">{say("You are in!")}</h1>
        <p className="text-cream/70">{game.title} {say("· The first question comes when the host starts.")}</p>
        <LangToggle className="mt-3 sm:hidden" />
      </div>

      {game.mode === "team" && (
        <section className="w-full max-w-2xl">
          {self.team_id ? <h2 className="mb-3 font-display text-2xl font-bold uppercase">{say("Your team")}</h2> : <Hint className="mb-4 animate-wiggle text-4xl">{say("Choose your team!")}</Hint>}
          {teams.length === 0 ? (
            <p className="text-cream/60">{say("The host is making the teams…")}</p>
          ) : (
            <div className="grid grid-cols-2 gap-3 sm:grid-cols-3">
              {teams.map((t) => {
                const members = players.filter((p) => p.team_id === t.id);
                const mine = self.team_id === t.id;
                return (
                  <button
                    key={t.id}
                    type="button"
                    onClick={() => choose(t.id)}
                    className={`rounded-2xl border-4 p-3 text-left transition ${mine ? "scale-105 bg-veil/15" : "bg-veil/5 hover:bg-veil/10"}`}
                    style={{ borderColor: mine ? t.color : "transparent", boxShadow: `inset 8px 0 0 ${t.color}` }}
                    aria-pressed={mine}
                  >
                    <p className="pl-2 text-lg font-bold">
                      {t.emoji} {t.name} {mine && "✓"}
                    </p>
                    <div className="flex min-h-7 flex-wrap gap-1 pl-2 text-sm text-cream/70">
                      {members.length ? members.map((m) => <Avatar key={m.id} id={m.avatar} size={26} />) : say("Nobody yet")}
                    </div>
                  </button>
                );
              })}
            </div>
          )}
          {error && <div className="mt-3"><Notice tone="error">{error}</Notice></div>}
        </section>
      )}

      <section className="w-full max-w-2xl">
        <h2 className="mb-3 text-cream/70">{players.length} {say("players ready")}</h2>
        <ul className="flex flex-wrap justify-center gap-2">
          {players.map((p) => (
            <li
              key={p.id}
              className={`flex animate-pop items-center gap-2 rounded-full py-1 pr-3 pl-1 ${p.id === self.id ? "bg-frame text-ink" : "bg-veil/10"}`}
            >
              <Avatar id={p.avatar} size={30} /> {p.nickname}
            </li>
          ))}
        </ul>
      </section>
    </div>
  );
}

export function QuestionScreen({ client, game, now, self, players, teams }: { client: SupabaseClient; game: Game; now: () => number; self: Player; players: Player[]; teams: Team[] }) {
  const say = useSay();
  const q = game.current_question!;
  const lang = useLang();
  const info = questionStage(game, now());
  // A question the host cancelled and started again is a new run with no answer yet.
  const run = `${q.id}@${game.starts_at}`;
  const [pick, setPick] = useState<number | null>(() => loadPicks()[run] ?? null);
  const [error, setError] = useState<string | null>(null);
  const lastTick = useRef<number | null>(null);
  const startsAt = Date.parse(game.starts_at!);
  const video = isVideo(q);

  // A tick every second of "get ready" and of the answer window; the last
  // five seconds of answering get a sharper beep.
  const secs = Math.ceil(info.msLeft / 1000);
  const hurry = info.stage === "answering" && secs <= 5;
  useEffect(() => {
    if ((info.stage === "countdown" || info.stage === "answering") && lastTick.current !== secs) {
      lastTick.current = secs;
      if (secs <= 0) return;
      if (hurry) sfx.hurry();
      else sfx.tick();
    }
  }, [info.stage, secs, hurry]);

  const choose = async (i: number) => {
    if (pick !== null) return;
    sfx.click();
    setPick(i);
    sessionStorage.setItem(PICKS_KEY, JSON.stringify({ ...loadPicks(), [run]: i }));
    try {
      await rpc(client, "submit_answer", { p_game_id: game.id, p_option: i });
    } catch (e) {
      if (errorCode(e) === "ALREADY_ANSWERED") return;
      setError(errorMessage(e));
      if (errorCode(e) !== "TIME_UP") setPick(null);
    }
  };

  const countdown = info.stage === "countdown";
  const settled = pick !== null || info.stage === "closed";
  // Until the options open the clip has the screen to itself; then it is over and makes room for them.
  const watching = video && (countdown || info.stage === "media");

  return (
    <div className="relative flex flex-1 flex-col">
      {countdown && (
        <div className="absolute inset-0 z-10 flex flex-col items-center justify-center gap-6 text-center">
          <p className="font-display text-2xl tracking-widest text-cream/70 uppercase">
            {say("Question")} {q.index + 1} / {q.total}
          </p>
          <DottedTitle text={say("Get ready")} className="text-5xl sm:text-6xl" />
          <span key={secs} className="animate-pop font-display text-8xl font-bold">
            {Math.max(secs, 1)}
          </span>
        </div>
      )}
      {/* Mounted during the countdown too, so the video is already loading. */}
      <div className={`flex flex-1 flex-col gap-3 ${countdown ? "invisible" : "animate-rise"}`}>
      <div className="flex items-center gap-3">
        <span className="rounded-lg bg-veil/10 px-3 py-1 font-display text-lg font-bold whitespace-nowrap">
          {q.index + 1} / {q.total}
        </span>
        <p className="flex-1 text-sm text-cream/70">
          {game.answered_count} / {players.length} {say("answered")}
        </p>
        {info.stage === "answering" && pick === null && <Hint className="animate-wiggle text-2xl whitespace-nowrap sm:text-3xl">{say("Your answer!")}</Hint>}
        {info.stage === "answering" && <TimerRing seconds={secs} fraction={info.fractionLeft} />}
      </div>

      {q.media_type === "none" && <h1 className="text-center text-2xl font-bold sm:text-3xl">{q.text}</h1>}

      {q.media_type !== "none" && (
        <>
          <QuestionMedia
            media={q}
            startsAtMs={video ? startsAt : null}
            now={now}
            over={!watching}
            className={`min-h-40 ${watching ? "max-h-[max(16rem,calc(100dvh-18rem))]" : video ? "max-h-[28vh] flex-1" : "max-h-[38vh] flex-1"} ${settled ? "max-xl:max-h-[24vh] max-xl:min-h-28" : ""}`}
          />
          {/* Under the picture, right above the options. */}
          <h1 className="text-center text-2xl font-bold sm:text-3xl">{q.text}</h1>
        </>
      )}

      {info.stage === "media" ? (
        <div className="panel flex items-center justify-center gap-3 p-4 text-center">
          <span className="animate-pulse-soft text-2xl">🎬</span>
          <span>{say("Answers open after the video ·")} {secs} {say("s")}</span>
        </div>
      ) : (
        <>
          <OptionGrid
            {...bilingual(q, lang)}
            mode={pick === null && info.stage === "answering" ? "answer" : "locked"}
            selected={pick}
            onPick={choose}
            shake={hurry && pick === null}
            compact={settled}
          />
          {/* Once there is nothing left to press: what happens next, and who else has answered. */}
          {settled && (
            <>
              <Hint className="animate-pop text-center text-xl sm:text-3xl">
                {pick === null ? say("⏰ Time is up!") : info.stage === "closed" ? say("Got it! The answer comes in a moment…") : say("Got it! Waiting for the others…")}
              </Hint>
              <WindowStrip game={game} players={players} teams={teams} selfId={self.id} />
            </>
          )}
        </>
      )}
      {error && <Notice tone="error">{error}</Notice>}
      </div>
    </div>
  );
}

/** Options in the language picked at the top right, with the other one under them. */
function bilingual(q: { options: string[]; options_en: string[] | null }, lang: Lang) {
  const other: Lang = lang === "tr" ? "en" : "tr";
  return {
    options: localizedOptions(q.options, q.options_en, lang),
    subtexts: q.options_en ? localizedOptions(q.options, q.options_en, other) : null,
    subFlag: other === "en" ? "🇬🇧" : "",
  };
}

function rankLine(rows: ReturnType<typeof playerRows>, id: string) {
  const i = rows.findIndex((r) => r.id === id);
  if (i === -1) return null;
  const mine = rows[i];
  if (mine.rank === 1) return translate("🏆 You are in the lead!");
  const ahead = rows.slice(0, i).reverse().find((r) => r.score > mine.score);
  return ahead
    ? translate("You are number {rank} · {points} behind {name}", { rank: mine.rank, name: ahead.name, points: formatNumber(ahead.score - mine.score) })
    : translate("You are number {rank}", { rank: mine.rank });
}

export function RevealScreen({ game, self, players, teams, now }: { game: Game; self: Player; players: Player[]; teams: Team[]; now: () => number }) {
  const say = useSay();
  const q = game.current_question!;
  const reveal = game.reveal!;
  const lang = useLang();
  const mine = reveal.results[self.id];
  const rows = useMemo(() => playerRows(game, players), [game, players]);
  const teamGain = self.team_id ? reveal.team_points?.[self.team_id] : undefined;
  const team = teams.find((t) => t.id === self.team_id);
  const proof = proofOf(game);
  const proofAt = game.proof_started_at && proof ? Date.parse(game.proof_started_at) : null;

  const verdict = !mine
    ? { text: say("No answer"), bg: "bg-veil/15", icon: "😶" }
    : mine.c
      ? { text: say("Correct!"), bg: "bg-ok text-white", icon: "🎉" }
      : { text: say("Wrong"), bg: "bg-bad text-white", icon: "😬" };
  const sticker = stickerFor(useLibrary(), q.id, Boolean(mine?.c));

  return (
    <div className="flex flex-1 flex-col gap-3 sm:gap-4">
      {/* A video is loaded out of sight as soon as the answer is shown, so it starts at once on every screen. */}
      {proof && (proofAt != null || isVideo(proof)) && (
        <section
          className={proofAt != null ? "flex animate-rise flex-col gap-2" : "pointer-events-none invisible absolute inset-x-0 top-0 -z-10"}
          aria-hidden={proofAt == null}
        >
          <p className="text-center font-display text-xl font-bold tracking-wide text-accent uppercase">{say("🎬 The proof")}</p>
          <QuestionMedia
            media={proof}
            startsAtMs={proofAt}
            standby
            now={now}
            className={`frame min-h-56 ${isVideo(proof) ? "max-h-[max(16rem,calc(100dvh-22rem))]" : "max-h-[55vh]"}`}
          />
        </section>
      )}
      <div className={`relative animate-pop rounded-3xl p-3 text-center sm:p-5 ${verdict.bg} ${proofAt != null ? "py-3" : ""}`}>
        {sticker && (
          // eslint-disable-next-line @next/next/no-img-element
          <img
            src={sticker.image_url}
            alt=""
            className="sticker absolute -top-6 -right-3 hidden w-28 rotate-12 rounded-2xl border-4 border-white bg-white shadow-xl sm:block"
          />
        )}
        <p className="font-display text-4xl font-bold uppercase sm:text-5xl">
          {proofAt == null && <span className="mr-2 sm:mr-0 sm:block" aria-hidden>{verdict.icon}</span>}
          <span>{verdict.text}</span>
        </p>
        {mine?.c && <p className="mt-1 animate-float-up font-display text-3xl font-bold">+{formatNumber(mine.p)}</p>}
        <p className="mt-1 sm:mt-2 sm:text-lg">{rankLine(rows, self.id)}</p>
        {team && teamGain != null && (
          <p className="mt-1 text-sm opacity-90">
            {say("{team} earned +{points} on this question", { team: `${team.emoji} ${team.name}`, points: teamGain })}
          </p>
        )}
      </div>
      {proofAt == null && (
        <>
          <h2 className="text-center text-xl font-bold">{q.text}</h2>
          <OptionGrid
            {...bilingual(q, lang)}
            mode="reveal"
            selected={mine?.o ?? null}
            correctIndex={reveal.correct_index}
            counts={reveal.counts}
            size="md"
          />
          <WindowStrip title={say("Who knew it?")} game={game} players={players.filter((p) => !p.is_kicked)} teams={teams} selfId={self.id} />
        </>
      )}
    </div>
  );
}

export function BoardScreen({ game, self, players, teams }: { game: Game; self: Player; players: Player[]; teams: Team[] }) {
  return (
    <div className="mx-auto flex w-full max-w-3xl flex-1 flex-col py-4">
      <BoardView game={game} players={players} teams={teams} highlightId={self.id} teamHighlightId={self.team_id} />
    </div>
  );
}

export function FinalScreen({ game, self, players, teams }: { game: Game; self: Player; players: Player[]; teams: Team[] }) {
  const say = useSay();
  const rows = useMemo(() => playerRows(game, players), [game, players]);
  const tRows = useMemo(() => teamRows(game, teams), [game, teams]);
  const team = game.mode === "team";
  const board = team ? tRows : rows;
  const myRank = rows.find((r) => r.id === self.id)?.rank;
  const myTeamRank = tRows.find((r) => r.id === self.team_id)?.rank;
  return (
    <div className="flex flex-1 flex-col items-center justify-center gap-8 py-6 text-center">
      <DottedTitle text={game.phase === "ended" ? say("Game over") : say("Winners")} className="text-[min(3rem,7.5vw)]" />
      <Podium rows={board.map((r) => ({ ...r, gained: 0 }))} highlightId={team ? self.team_id : self.id} />
      <p className="text-xl">
        {team && myTeamRank ? say("Your team came in at number {rank} · ", { rank: myTeamRank }) : ""}
        {myRank ? say("You finished at number {rank}!", { rank: myRank }) : ""}
      </p>
      {game.phase === "ended" && <p className="text-cream/70">{say("Thanks for playing 💜")}</p>}
      <button
        type="button"
        onClick={openFeedback}
        className="rounded-full border border-veil/20 bg-veil/5 px-5 py-2 font-bold hover:bg-veil/10"
      >
        {say("💬 How was it? Leave feedback")}
      </button>
    </div>
  );
}
