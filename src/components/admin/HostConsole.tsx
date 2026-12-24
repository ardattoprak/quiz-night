"use client";

import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import Link from "next/link";
import { useParams, useRouter } from "next/navigation";
import QRCode from "qrcode";
import { errorMessage, isUnreachable } from "@/core/errors";
import { hasMoved, questionStage, type QuestionStage } from "@/core/stage";
import { TEAM_PRESETS } from "@/core/theme";
import { isVideo, proofOf, type Game, type Player, type Question, type Team } from "@/core/types";
import { playerRows, teamRows } from "@/lib/boards";
import { useGameState, useHostAnswers, useServerClock, useTick } from "@/lib/game-hooks";
import { rpc } from "@/lib/supabase";
import { unlockAudio } from "@/lib/sound";
import { Avatar, Button, DottedTitle, Notice, Spinner, TimerRing } from "@/components/ui";
import { QuestionMedia } from "@/components/game/QuestionMedia";
import { OptionGrid } from "@/components/game/OptionGrid";
import { Leaderboard } from "@/components/game/Leaderboard";
import { Podium } from "@/components/game/Podium";
import { BoardView } from "@/components/game/BoardView";
import { useAdmin } from "./AdminGate";
import { useSay } from "@/lib/lang";

const STAGE_LABEL: Record<QuestionStage, string> = {
  countdown: "Get-ready countdown",
  media: "Video playing",
  answering: "Answers open",
  closed: "Time is up",
};

export interface Action {
  label: string;
  run: () => Promise<unknown>;
  variant?: "primary" | "secondary" | "success" | "danger" | "ghost";
}

const BACK_LABEL: Partial<Record<Game["phase"], string>> = {
  question: "↩ Cancel this question",
  reveal: "↩ Take the answer back",
  leaderboard: "↩ Back to the answer",
  podium: "↩ Back to the scores",
  ended: "↩ Back to the podium",
};

// How long each screen stays up in automatic mode.
const AUTO_HOLD = { closed: 2000, beforeProof: 3500, afterProof: 2500, reveal: 7000, board: 7000 };

interface AutoStep {
  key: string;
  /** Server time to run it at. */
  at: number;
  label: string;
  fn: string;
}

/** What automatic mode does next, and when; nothing in the lobby or on the podium. */
function autoStep(game: Game, isLast: boolean): AutoStep | null {
  const q = game.current_question_id;
  const since = Date.parse(game.updated_at);
  switch (game.phase) {
    case "question":
      return { key: `reveal:${q}:${game.answers_close_at}`, at: Date.parse(game.answers_close_at!) + AUTO_HOLD.closed, label: "Correct answer", fn: "reveal_question" };
    case "reveal": {
      const proof = proofOf(game);
      if (proof && !game.proof_started_at) return { key: `proof:${q}`, at: since + AUTO_HOLD.beforeProof, label: "Proof scene", fn: "show_proof" };
      if (proof && game.proof_started_at) {
        const secs = isVideo(proof) ? (proof.media_duration_sec ?? 10) : 6;
        return { key: `board:${q}:${game.proof_started_at}`, at: Date.parse(game.proof_started_at) + secs * 1000 + AUTO_HOLD.afterProof, label: "Scores", fn: "show_leaderboard" };
      }
      return { key: `board:${q}`, at: since + AUTO_HOLD.reveal, label: "Scores", fn: "show_leaderboard" };
    }
    case "leaderboard":
      return { key: `next:${q}`, at: since + AUTO_HOLD.board, label: isLast ? "Podium" : "Next question", fn: isLast ? "show_podium" : "start_question" };
    default:
      return null;
  }
}

/** Automatic mode: the game moves on by itself; it can be switched on and off at any time. */
function useAutoPilot(
  gameId: string,
  game: Game | null,
  isLast: boolean,
  busy: boolean,
  now: () => number,
  call: (fn: string, args: Record<string, unknown>) => Promise<Game | "unreachable" | undefined>,
) {
  // Kept per game, so a refresh in the middle of the night keeps it on.
  const storageKey = `qn-auto-${gameId}`;
  const [auto, setAutoState] = useState(() => localStorage.getItem(storageKey) === "1");
  const fired = useRef<string | null>(null);
  const [tries, setTries] = useState(0);
  const setAuto = useCallback(
    (on: boolean) => {
      fired.current = null;
      setAutoState(on);
      localStorage.setItem(storageKey, on ? "1" : "0");
    },
    [storageKey],
  );
  const step = useMemo(() => (game && auto ? autoStep(game, isLast) : null), [game, auto, isLast]);
  useTick(250, Boolean(step));

  useEffect(() => {
    if (!step || !game || busy || fired.current === step.key) return;
    const id = setTimeout(async () => {
      fired.current = step.key;
      const result = await call(step.fn, { p_game_id: game.id });
      if (result === "unreachable") {
        // The internet is gone for a moment: the same step again, until it is back.
        await new Promise((r) => setTimeout(r, 2000));
        if (fired.current === step.key) fired.current = null;
        setTries((n) => n + 1);
      } else if (!result) {
        // The server refused the step; trying again would only loop.
        setAuto(false);
      }
    }, Math.max(0, step.at - now()));
    return () => clearTimeout(id);
  }, [step, game, busy, now, call, setAuto, tries]);

  return { auto, setAuto, step };
}

export function HostConsole() {
  const say = useSay();
  const { id: gameId } = useParams<{ id: string }>();
  const { client } = useAdmin();
  const router = useRouter();
  const { game, players, teams, error: loadError, connected, refetch } = useGameState(client, gameId);
  const { now, ready: clockReady } = useServerClock(client);
  const [questions, setQuestions] = useState<Map<string, Question>>(new Map());
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const answers = useHostAnswers(client, gameId, game?.phase === "question" || game?.phase === "reveal" ? game.current_question_id : null);
  useTick(100, game?.phase === "question" || Boolean(game?.proof_started_at));

  useEffect(() => {
    if (!game?.quiz_id) return;
    client
      .from("questions")
      .select("*")
      .eq("quiz_id", game.quiz_id)
      .then(({ data }) => setQuestions(new Map(((data as Question[]) ?? []).map((q) => [q.id, q]))));
  }, [client, game?.quiz_id]);

  const call = useCallback(
    async (fn: string, args: Record<string, unknown>) => {
      setBusy(true);
      setError(null);
      try {
        return await rpc<Game>(client, fn, args);
      } catch (e) {
        // On a bad connection the step can be done and its reply lost; the browser
        // may then send it again and be refused. If the game moved on, all is well.
        const { data } = await client.from("games").select("*").eq("id", gameId).maybeSingle<Game>();
        if (data && game && hasMoved(game, data)) {
          await refetch();
          return data;
        }
        setError(errorMessage(e));
        if (isUnreachable(e)) return "unreachable" as const;
      } finally {
        setBusy(false);
      }
    },
    [client, gameId, game, refetch],
  );

  const active = useMemo(() => players.filter((p) => !p.is_kicked), [players]);
  const stage = game?.phase === "question" ? questionStage(game, now()) : null;
  const isLast = game ? game.current_index >= game.question_ids.length - 1 : false;
  // Until the clock is in step with the server, a fast local clock would end questions early.
  const pilot = useAutoPilot(gameId, game, isLast, busy || !clockReady, now, call);
  const { setAuto } = pilot;

  const back: Action | null = useMemo(() => {
    const label = game ? BACK_LABEL[game.phase] : undefined;
    if (!game || !label) return null;
    return {
      label: say(label),
      variant: "ghost",
      run: async () => {
        if (game.phase === "question" && !confirm(say("Cancel this question? The answers given are deleted and you go back one screen."))) return;
        // Going back by hand; automatic mode would only move on again.
        setAuto(false);
        return call("go_back", { p_game_id: game.id });
      },
    };
  }, [game, call, setAuto, say]);

  const actions: Action[] = useMemo(() => {
    if (!game) return [];
    const g = { p_game_id: game.id };
    const next: Action = isLast
      ? { label: say("Go to the podium 🏆"), run: () => call("show_podium", g), variant: "success" }
      : { label: say("Next question →"), run: () => call("start_question", g), variant: "success" };
    switch (game.phase) {
      case "lobby":
        return [{ label: say("Start the game ▶"), run: () => call("start_question", g), variant: "success" }];
      case "question":
        return stage?.stage === "closed"
          ? [{ label: say("Show the correct answer"), run: () => call("reveal_question", g) }]
          : [
              { label: say("End the time ⏹"), run: () => call("close_answers", g), variant: "danger" },
              { label: say("Show the correct answer"), run: () => call("reveal_question", g), variant: "ghost" },
            ];
      case "reveal": {
        const proof: Action[] = proofOf(game)
          ? [{ label: game.proof_started_at ? say("🎬 Play the scene again") : say("🎬 Play the scene"), run: () => call("show_proof", g), variant: "secondary" }]
          : [];
        const rest: Action[] = [{ label: say("Show the scores"), run: () => call("show_leaderboard", g) }, { ...next, variant: "ghost" }];
        // Before the clip has played it is the obvious next step; after, moving on is.
        return game.proof_started_at ? [...rest, ...proof] : [...proof, ...rest];
      }
      case "leaderboard":
        return [next];
      case "podium":
        return [{ label: say("End the game"), run: () => call("end_game", g), variant: "secondary" }];
      default:
        return [];
    }
  }, [game, stage?.stage, isLast, call, say]);

  // Space or Enter runs the main action, like clicking through slides.
  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      const target = e.target as HTMLElement;
      if (target.closest("input, textarea, select, button")) return;
      if ((e.key === " " || e.key === "Enter") && actions[0] && !busy) {
        e.preventDefault();
        actions[0].run();
      }
    };
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, [actions, busy]);

  if (!game) {
    return loadError ? <Notice tone="error">{errorMessage(loadError)}</Notice> : <Spinner label={say("Loading the game…")} />;
  }

  const current = game.current_question_id ? questions.get(game.current_question_id) : undefined;
  const nextId = game.question_ids[game.current_index + 1];
  const nextQuestion = nextId ? questions.get(nextId) : undefined;

  return (
    <div className="flex flex-col gap-4">
      <div className="flex flex-wrap items-center gap-3">
        <h1 className="text-xl font-bold">{game.title}</h1>
        <span className="rounded-lg bg-frame px-3 py-1 font-display text-2xl font-bold tracking-[0.2em] text-ink">{game.pin}</span>
        <span className={`text-sm ${connected ? "text-ok" : "text-bad"}`}>{connected ? say("● live") : say("● connecting")}</span>
        <span className="flex-1" />
        <Link href={`/play/${game.pin}`} target="_blank" className="text-sm text-cream/60 underline hover:text-cream">
          {say("Open a player screen in a new tab")}
        </Link>
      </div>

      {error && <Notice tone="error">{error}</Notice>}

      {game.phase === "lobby" && <LobbyPanel game={game} players={active} teams={teams} call={call} />}

      {(game.phase === "question" || game.phase === "reveal" || game.phase === "leaderboard") && (
        <div className="grid gap-4 xl:grid-cols-[1fr_380px]">
          {game.phase === "leaderboard" ? (
            <section className="frame bg-door-800 p-4 sm:p-6">
              <BoardView key={game.current_question_id} game={game} players={players} teams={teams} />
            </section>
          ) : (
            <QuestionPanel game={game} question={current} stage={stage?.stage ?? null} msLeft={stage?.msLeft ?? 0} fraction={stage?.fractionLeft ?? 0} now={now} answers={answers} />
          )}
          <aside className="flex flex-col gap-4">
            <Controls actions={actions} busy={busy} back={back} pilot={pilot} now={now} />
            <AnswerPanel game={game} players={active} answers={answers} />
            {game.phase !== "leaderboard" && <MiniBoard game={game} players={players} teams={teams} />}
            <NextPreview question={nextQuestion} index={game.current_index + 1} />
          </aside>
        </div>
      )}

      {(game.phase === "podium" || game.phase === "ended") && (
        <FinalPanel
          game={game}
          players={players}
          teams={teams}
          actions={actions}
          back={back}
          busy={busy}
          onReplay={async () => {
            const g = await call("create_game", { p_quiz_id: game.quiz_id, p_mode: game.mode });
            if (g && g !== "unreachable") router.push(`/admin/game/${g.id}`);
          }}
        />
      )}

      {game.phase === "lobby" && <Controls actions={actions} busy={busy || (game.mode === "team" && teams.length === 0)} pilot={pilot} now={now} />}
    </div>
  );
}

export function Controls({
  actions,
  busy,
  back = null,
  pilot,
  now,
}: {
  actions: Action[];
  busy: boolean;
  back?: Action | null;
  pilot?: { auto: boolean; setAuto: (on: boolean) => void; step: AutoStep | null };
  now?: () => number;
}) {
  const say = useSay();
  const left = pilot?.step && now ? Math.max(0, Math.ceil((pilot.step.at - now()) / 1000)) : null;
  return (
    <div className="flex flex-col gap-2">
      {pilot && (
        <div className={`flex items-center gap-3 rounded-xl px-3 py-2 ${pilot.auto ? "bg-ok/15" : "bg-veil/5"}`}>
          <button
            type="button"
            role="switch"
            aria-checked={pilot.auto}
            onClick={() => pilot.setAuto(!pilot.auto)}
            className={`relative h-7 w-12 shrink-0 rounded-full transition ${pilot.auto ? "bg-ok" : "bg-veil/25"}`}
            aria-label={say("Automatic mode")}
          >
            <span className={`absolute top-1 h-5 w-5 rounded-full bg-white shadow transition-all ${pilot.auto ? "left-6" : "left-1"}`} />
          </button>
          <div className="min-w-0 flex-1 text-sm leading-tight">
            <p className="font-bold">{say("🤖 Automatic mode")}</p>
            <p className="truncate text-cream/65">
              {!pilot.auto
                ? say("Off · you press every step")
                : pilot.step
                  ? `${say(pilot.step.label)} ${left ? say("in {n} s", { n: left }) : say("coming…")}`
                  : say("On · runs by itself once the game starts")}
            </p>
          </div>
        </div>
      )}
      {actions.map((a, i) => (
        <Button
          key={a.label}
          size={i === 0 ? "lg" : "md"}
          variant={a.variant ?? "primary"}
          disabled={busy}
          onClick={() => {
            unlockAudio();
            a.run();
          }}
        >
          {a.label}
        </Button>
      ))}
      {back && (
        <button
          type="button"
          disabled={busy}
          onClick={back.run}
          className="self-center rounded-full px-4 py-1.5 text-sm font-bold text-cream/70 hover:bg-veil/10 hover:text-cream disabled:opacity-40"
        >
          {back.label}
        </button>
      )}
      {actions.length > 0 && <p className="text-center text-xs text-cream/50">{say("Shortcut: the space bar presses the first button")}</p>}
    </div>
  );
}

function LobbyPanel({ game, players, teams, call }: { game: Game; players: Player[]; teams: Team[]; call: (fn: string, a: Record<string, unknown>) => Promise<unknown> }) {
  const say = useSay();
  const { client } = useAdmin();
  const [qr, setQr] = useState<string | null>(null);
  const [teamName, setTeamName] = useState("");
  const [error, setError] = useState<string | null>(null);
  // Only rendered in the browser, once the game has loaded.
  const [origin] = useState(() => window.location.host);

  useEffect(() => {
    const url = `${window.location.origin}/play/${game.pin}`;
    QRCode.toDataURL(url, { margin: 1, width: 320, color: { dark: "#1e1426", light: "#fff7e6" } }).then(setQr);
  }, [game.pin]);

  const addTeam = async (t: { name: string; emoji: string; color: string }) => {
    setError(null);
    const { error } = await client.from("teams").insert({ game_id: game.id, ...t });
    if (error) setError(error.code === "23505" ? say("There is already a team with this name.") : errorMessage(error));
  };

  const removeTeam = async (id: string) => {
    const { error } = await client.from("teams").delete().eq("id", id);
    if (error) setError(errorMessage(error));
  };

  const unused = TEAM_PRESETS.filter((p) => !teams.some((t) => t.emoji === p.emoji));

  return (
    <div className="grid gap-4 lg:grid-cols-[1fr_360px]">
      <section
        className="frame flex flex-col items-center gap-5 bg-door-800 bg-cover bg-center p-6 text-center sm:flex-row sm:text-left"
        style={{
          backgroundImage:
            "linear-gradient(90deg, color-mix(in srgb, var(--color-door-800) 96%, transparent) 45%, color-mix(in srgb, var(--color-door-800) 55%, transparent)), url(/theme/banner.svg)",
        }}
      >
        {qr && (
          // eslint-disable-next-line @next/next/no-img-element
          <img src={qr} alt={say("QR code to join, PIN {pin}", { pin: game.pin })} className="h-48 w-48 rounded-xl" />
        )}
        <div className="flex flex-col gap-2">
          <p className="text-cream/70">{say("To join, go to")}</p>
          <p className="text-2xl font-bold break-all">{origin}</p>
          <p className="text-cream/70">{say("and enter this PIN:")}</p>
          <p className="font-display text-7xl font-bold tracking-[0.15em] text-accent">{game.pin}</p>
        </div>
      </section>

      <section className="panel flex flex-col gap-3 p-4">
        <h2 className="font-display text-xl font-bold uppercase">{say("Game mode")}</h2>
        <div className="grid grid-cols-2 gap-2">
          {(["individual", "team"] as const).map((m) => (
            <button
              key={m}
              type="button"
              onClick={() => m !== game.mode && call("set_game_mode", { p_game_id: game.id, p_mode: m })}
              className={`rounded-xl px-3 py-3 font-bold ${game.mode === m ? "bg-frame text-ink" : "bg-veil/10 hover:bg-veil/20"}`}
              aria-pressed={game.mode === m}
            >
              {m === "individual" ? say("🙋 Solo") : say("👯 Teams")}
            </button>
          ))}
        </div>
        {game.mode === "team" && (
          <div className="flex flex-col gap-2">
            <p className="text-sm text-cream/70">{say("A team scores the average of its members on each question. Anyone without a team joins the smallest one at the start.")}</p>
            <ul className="flex flex-col gap-1">
              {teams.map((t) => (
                <li key={t.id} className="flex items-center gap-2 rounded-lg bg-veil/5 px-3 py-2" style={{ boxShadow: `inset 5px 0 0 ${t.color}` }}>
                  <span>{t.emoji}</span>
                  <span className="flex-1 font-bold">{t.name}</span>
                  <span className="text-sm text-cream/60">{say("{n} in the team", { n: players.filter((p) => p.team_id === t.id).length })}</span>
                  <button type="button" className="text-cream/50 hover:text-bad" onClick={() => removeTeam(t.id)} aria-label={say("Delete team {name}", { name: t.name })}>
                    ✕
                  </button>
                </li>
              ))}
            </ul>
            <div className="flex flex-wrap gap-1">
              {unused.map((p) => (
                <button key={p.name} type="button" onClick={() => addTeam({ ...p, name: say(p.name) })} className="rounded-full bg-veil/10 px-2 py-1 text-sm hover:bg-veil/20">
                  + {p.emoji} {say(p.name)}
                </button>
              ))}
            </div>
            <form
              className="flex gap-2"
              onSubmit={(e) => {
                e.preventDefault();
                if (!teamName.trim()) return;
                const color = TEAM_PRESETS[teams.length % TEAM_PRESETS.length].color;
                addTeam({ name: teamName.trim(), emoji: "⭐", color });
                setTeamName("");
              }}
            >
              <input className="field py-1.5" placeholder={say("Your own team name")} maxLength={30} value={teamName} onChange={(e) => setTeamName(e.target.value)} />
              <Button size="sm" variant="secondary" type="submit">
                {say("Add")}
              </Button>
            </form>
            {error && <Notice tone="error">{error}</Notice>}
          </div>
        )}
      </section>

      <section className="panel flex flex-col gap-3 p-4 lg:col-span-2">
        <h2 className="font-display text-xl font-bold uppercase">{say("Players ·")} {players.length}</h2>
        {players.length === 0 ? (
          <p className="text-cream/60">{say("Nobody has joined yet. Paste the PIN into your group chat 😉")}</p>
        ) : (
          <ul className="flex flex-wrap gap-2">
            {players.map((p) => {
              const team = teams.find((t) => t.id === p.team_id);
              return (
                <li key={p.id} className="group flex animate-pop items-center gap-2 rounded-full bg-veil/10 py-1.5 pr-2 pl-3" style={team ? { boxShadow: `inset 0 -3px 0 ${team.color}` } : undefined}>
                  <Avatar id={p.avatar} size={28} />
                  <span className="font-bold">{p.nickname}</span>
                  <button
                    type="button"
                    className="rounded-full px-1 text-cream/40 hover:text-bad"
                    onClick={() => confirm(say("Remove {name} from the game?", { name: p.nickname })) && call("kick_player", { p_player_id: p.id })}
                    aria-label={say("Remove player {name}", { name: p.nickname })}
                  >
                    ✕
                  </button>
                </li>
              );
            })}
          </ul>
        )}
      </section>
    </div>
  );
}

export function QuestionPanel({
  game,
  question,
  stage,
  msLeft,
  fraction,
  now,
  answers,
}: {
  game: Game;
  question: Question | undefined;
  stage: QuestionStage | null;
  msLeft: number;
  fraction: number;
  now: () => number;
  answers: { option_index: number }[];
}) {
  const say = useSay();
  const [hearVideo, setHearVideo] = useState(false);
  const q = game.current_question!;
  const reveal = game.reveal;
  const proof = proofOf(game);
  const counts = reveal?.counts ?? q.options.map((_, i) => answers.filter((a) => a.option_index === i).length);
  const secs = Math.ceil(msLeft / 1000);

  return (
    <section className="frame flex flex-col gap-4 bg-door-800 p-4 sm:p-5">
      <div className="flex flex-wrap items-center gap-3">
        <span className="rounded-lg bg-veil/10 px-3 py-1 font-display text-xl font-bold">
          {say("Question")} {q.index + 1} / {q.total}
        </span>
        <span className="flex-1 text-cream/70">
          {game.phase === "question" && stage ? say(STAGE_LABEL[stage]) : game.phase === "reveal" ? say("The answer is out") : say("Showing the scores")}
          {stage === "countdown" && ` · ${secs}`}
          {stage === "media" && say(" · answers open in {n} s", { n: secs })}
        </span>
        {isVideo(q) && game.phase === "question" && (
          <button type="button" className="rounded-full bg-veil/10 px-3 py-1 text-sm hover:bg-veil/20" onClick={() => setHearVideo((h) => !h)}>
            {hearVideo ? say("🔊 Video sound on") : say("🔈 Video sound off")}
          </button>
        )}
        {stage === "answering" && <TimerRing seconds={secs} fraction={fraction} />}
      </div>

      <div className="relative flex flex-col gap-4">
        {/* Players see a countdown first; so does a shared host screen. The question stays mounted underneath so its video loads. */}
        {stage === "countdown" && (
          <div className="absolute inset-0 z-10 flex flex-col items-center justify-center gap-3 rounded-xl bg-door-800 text-center">
            <DottedTitle text={say("Get ready")} className="text-5xl" />
            <span key={secs} className="animate-pop font-display text-8xl font-bold">
              {Math.max(secs, 1)}
            </span>
            <p className="text-cream/60">{say("Players see a countdown; the question is about to appear.")}</p>
          </div>
        )}

        {q.media_type === "none" && <h2 className="text-2xl font-bold sm:text-3xl">{q.text}</h2>}

        {q.media_type !== "none" && (
          <>
            <QuestionMedia
              key={q.id}
              media={q}
              startsAtMs={isVideo(q) && game.phase === "question" ? Date.parse(game.starts_at!) : null}
              now={now}
              silent={!hearVideo}
              className="max-h-[42vh] min-h-48"
            />
            <h2 className="text-2xl font-bold sm:text-3xl">{q.text}</h2>
          </>
        )}

        {game.phase === "reveal" && proof && (game.proof_started_at || isVideo(proof)) && (
          <div
            className={game.proof_started_at ? "flex flex-col gap-2" : "pointer-events-none invisible absolute inset-x-0 top-0 -z-10"}
            aria-hidden={!game.proof_started_at}
          >
            <p className="font-display text-lg font-bold text-accent uppercase">{say("🎬 The proof scene is playing")}</p>
            <QuestionMedia
              media={proof}
              startsAtMs={game.proof_started_at ? Date.parse(game.proof_started_at) : null}
              standby
              now={now}
              silent={!hearVideo}
              className="max-h-[42vh] min-h-48"
            />
            <button type="button" className="self-start rounded-full bg-veil/10 px-3 py-1 text-sm hover:bg-veil/20" onClick={() => setHearVideo((h) => !h)}>
              {hearVideo ? say("🔊 Scene sound on") : say("🔈 Scene sound off")}
            </button>
          </div>
        )}

        <OptionGrid
          options={q.options}
          subtexts={q.options_en}
          mode="host"
          correctIndex={question?.correct_index ?? reveal?.correct_index ?? null}
          counts={counts}
          size="md"
        />

        {question?.host_note && (
          <div className="rounded-xl bg-frame/90 p-3 text-ink">
            <p className="text-xs font-bold tracking-wider uppercase">{say("Host note")}</p>
            <p className="whitespace-pre-wrap">{question.host_note}</p>
          </div>
        )}
      </div>
    </section>
  );
}

export function AnswerPanel({ game, players, answers }: { game: Game; players: Player[]; answers: { player_id: string; points: number; response_ms: number }[] }) {
  const say = useSay();
  const byPlayer = new Map(answers.map((a) => [a.player_id, a]));
  const revealed = game.phase !== "question";
  return (
    <section className="panel flex flex-col gap-2 p-4">
      <h3 className="font-display text-xl font-bold uppercase">
        {say("Answered")} {game.reveal ? Object.keys(game.reveal.results).length : answers.length} / {players.length}
      </h3>
      <ul className="flex flex-wrap gap-1.5">
        {players.map((p) => {
          const a = byPlayer.get(p.id);
          const r = game.reveal?.results[p.id];
          return (
            <li
              key={p.id}
              className={`rounded-full px-2.5 py-1 text-sm ${
                revealed && r ? (r.c ? "bg-ok/80" : "bg-bad/80") : a ? "bg-veil/25" : "bg-veil/5 text-cream/50"
              }`}
              title={a ? say("{n} s", { n: (a.response_ms / 1000).toFixed(1) }) : undefined}
            >
              <Avatar id={p.avatar} size={20} className="mr-1 inline-block align-middle" />
              {p.nickname} {a && !revealed && "✓"}
              {revealed && r?.c && ` +${r.p}`}
            </li>
          );
        })}
      </ul>
    </section>
  );
}

export function MiniBoard({ game, players, teams }: { game: Game; players: Player[]; teams: Team[] }) {
  const say = useSay();
  const rows = useMemo(() => playerRows(game, players), [game, players]);
  const tRows = useMemo(() => teamRows(game, teams), [game, teams]);
  return (
    <section className="panel flex flex-col gap-2 p-4">
      <h3 className="font-display text-xl font-bold uppercase">{say("Scores")}</h3>
      {game.mode === "team" && <Leaderboard rows={tRows} max={6} />}
      <Leaderboard rows={rows} max={game.mode === "team" ? 5 : 8} />
    </section>
  );
}

export function NextPreview({ question, index }: { question: Question | undefined; index: number }) {
  const say = useSay();
  if (!question) {
    return <section className="panel p-4 text-sm text-cream/60">{say("That was the last question. The podium is next 🏆")}</section>;
  }
  return (
    <section className="panel flex flex-col gap-1 p-4 text-sm">
      <h3 className="font-display text-lg font-bold text-cream/70 uppercase">{say("Next · question {n}", { n: index + 1 })}</h3>
      <p className="font-bold">{question.text || say("(no text)")}</p>
      <p className="text-cream/60">
        {say("Correct:")} {question.options[question.correct_index]} · {question.time_limit_sec} {say("s")}
        {question.media_type !== "none" && ` ${say("· with media")}`}
      </p>
    </section>
  );
}

function FinalPanel({
  game,
  players,
  teams,
  actions,
  back,
  busy,
  onReplay,
}: {
  game: Game;
  players: Player[];
  teams: Team[];
  actions: Action[];
  back: Action | null;
  busy: boolean;
  onReplay: () => void;
}) {
  const say = useSay();
  const rows = useMemo(() => playerRows(game, players), [game, players]);
  const tRows = useMemo(() => teamRows(game, teams), [game, teams]);
  const podiumRows = game.mode === "team" ? tRows : rows;
  return (
    <div className="grid gap-4 xl:grid-cols-[1fr_380px]">
      <section className="frame flex flex-col items-center gap-6 bg-door-800 p-6">
        <DottedTitle text={game.phase === "ended" ? say("Game over") : say("Winners")} className="text-[min(3rem,6.5vw)]" />
        <Podium rows={podiumRows.map((r) => ({ ...r, gained: 0 }))} />
      </section>
      <aside className="flex flex-col gap-4">
        <Controls actions={actions} busy={busy} back={back} />
        {game.phase === "ended" && (
          <>
            <Button variant="success" onClick={onReplay} disabled={busy}>
              {say("New game with this quiz")}
            </Button>
            <Link href="/admin" className="text-center text-cream/70 underline">
              {say("Back to the quizzes")}
            </Link>
          </>
        )}
        <section className="panel flex flex-col gap-2 p-4">
          <h3 className="font-display text-xl font-bold uppercase">{say("Final scores")}</h3>
          {game.mode === "team" && <Leaderboard rows={tRows.map((r) => ({ ...r, gained: 0, prevRank: null }))} max={10} />}
          <Leaderboard rows={rows.map((r) => ({ ...r, gained: 0, prevRank: null }))} max={50} />
        </section>
      </aside>
    </div>
  );
}
