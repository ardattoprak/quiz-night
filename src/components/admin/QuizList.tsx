"use client";

import { useCallback, useEffect, useRef, useState } from "react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { errorMessage } from "@/core/errors";
import { exportQuiz, parseQuizFile } from "@/core/quiz-io";
import type { Game, Quiz } from "@/core/types";
import { rpc } from "@/lib/supabase";
import { Button, DottedTitle, Notice, Spinner } from "@/components/ui";
import { useAdmin } from "./AdminGate";
import { createQuizFromFile, downloadJson, loadQuiz, slug } from "./quiz-data";
import { useLang, useSay } from "@/lib/lang";
import { locale } from "@/core/i18n";

type QuizRow = Quiz & { questions: { count: number }[] };
type GameRow = Pick<Game, "id" | "pin" | "title" | "phase" | "created_at">;

const PHASE_LABEL: Record<string, string> = {
  lobby: "In the lobby",
  question: "In a question",
  reveal: "Answer shown",
  leaderboard: "Showing scores",
  podium: "On the podium",
};

export function QuizList() {
  const say = useSay();
  const lang = useLang();
  const { client, user } = useAdmin();
  const router = useRouter();
  const [quizzes, setQuizzes] = useState<QuizRow[] | null>(null);
  const [games, setGames] = useState<GameRow[]>([]);
  const [busy, setBusy] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);
  const fileInput = useRef<HTMLInputElement>(null);

  const fetchLists = useCallback(async () => {
    const [q, g] = await Promise.all([
      client.from("quizzes").select("*, questions(count)").order("updated_at", { ascending: false }),
      client
        .from("games")
        .select("id, pin, title, phase, created_at")
        .eq("host_id", user.id)
        .neq("phase", "ended")
        .order("created_at", { ascending: false }),
    ]);
    return { quizzes: (q.data as QuizRow[]) ?? [], games: (g.data as GameRow[]) ?? [], error: q.error };
  }, [client, user.id]);

  const apply = useCallback((lists: Awaited<ReturnType<typeof fetchLists>>) => {
    if (lists.error) setError(errorMessage(lists.error));
    setQuizzes(lists.quizzes);
    setGames(lists.games);
  }, []);
  const load = async () => apply(await fetchLists());

  useEffect(() => {
    fetchLists().then(apply);
  }, [fetchLists, apply]);

  const run = async (key: string, fn: () => Promise<void>) => {
    setBusy(key);
    setError(null);
    try {
      await fn();
    } catch (e) {
      setError(errorMessage(e));
    } finally {
      setBusy(null);
    }
  };

  const newQuiz = () =>
    run("new", async () => {
      const { data, error } = await client.from("quizzes").insert({ title: say("New quiz") }).select("id").single();
      if (error) throw error;
      router.push(`/admin/quiz/${data.id}`);
    });

  const host = (quizId: string) =>
    run(`play-${quizId}`, async () => {
      const game = await rpc<Game>(client, "create_game", { p_quiz_id: quizId, p_mode: "individual" });
      router.push(`/admin/game/${game.id}`);
    });

  const duplicate = (quizId: string) =>
    run(`dup-${quizId}`, async () => {
      const { quiz, questions } = await loadQuiz(client, quizId);
      await createQuizFromFile(client, exportQuiz(quiz, questions), say("{title} (copy)", { title: quiz.title }).slice(0, 120));
      await load();
    });

  const download = (quizId: string) =>
    run(`exp-${quizId}`, async () => {
      const { quiz, questions } = await loadQuiz(client, quizId);
      downloadJson(`${slug(quiz.title)}.json`, exportQuiz(quiz, questions));
    });

  const remove = (quiz: QuizRow) => {
    if (!confirm(say("Delete \"{title}\" and all its questions? This cannot be undone.", { title: quiz.title }))) return;
    run(`del-${quiz.id}`, async () => {
      const { error } = await client.from("quizzes").delete().eq("id", quiz.id);
      if (error) throw error;
      await load();
    });
  };

  const importFile = (file: File) =>
    run("import", async () => {
      const data = parseQuizFile(JSON.parse(await file.text()));
      const id = await createQuizFromFile(client, data);
      router.push(`/admin/quiz/${id}`);
    });

  /** Ten questions of general knowledge, in the language of the app. */
  const addSample = () =>
    run("sample", async () => {
      const file = await fetch(`/samples/quiz.${lang}.json`);
      const id = await createQuizFromFile(client, parseQuizFile(await file.json()));
      router.push(`/admin/quiz/${id}`);
    });

  const endGame = (gameId: string) =>
    run(`end-${gameId}`, async () => {
      await rpc(client, "end_game", { p_game_id: gameId });
      await load();
    });

  return (
    <div className="flex flex-col gap-8">
      <div className="flex flex-wrap items-center gap-3">
        <DottedTitle text={say("Quizzes")} className="flex-1 text-4xl" />
        <input
          ref={fileInput}
          type="file"
          accept="application/json,.json"
          className="hidden"
          onChange={(e) => {
            const f = e.target.files?.[0];
            e.target.value = "";
            if (f) importFile(f);
          }}
        />
        <Button variant="ghost" onClick={() => fileInput.current?.click()} disabled={busy === "import"}>
          {say("⬆ Import JSON")}
        </Button>
        <Button onClick={newQuiz} disabled={busy === "new"}>
          {say("+ New quiz")}
        </Button>
      </div>

      {error && <Notice tone="error">{error}</Notice>}

      {games.length > 0 && (
        <section className="flex flex-col gap-3">
          <h2 className="font-display text-2xl font-bold uppercase">{say("Games in progress")}</h2>
          {games.map((g) => (
            <div key={g.id} className="panel flex flex-wrap items-center gap-3 p-4">
              <span className="font-display text-2xl tracking-widest text-accent">{g.pin}</span>
              <span className="flex-1 font-bold">{g.title}</span>
              <span className="text-sm text-cream/60">{say(PHASE_LABEL[g.phase] ?? g.phase)}</span>
              <Link href={`/admin/game/${g.id}`}>
                <Button size="sm">{say("Back to the console")}</Button>
              </Link>
              <Button size="sm" variant="ghost" onClick={() => endGame(g.id)} disabled={busy === `end-${g.id}`}>
                {say("End game")}
              </Button>
            </div>
          ))}
        </section>
      )}

      {!quizzes ? (
        <Spinner />
      ) : quizzes.length === 0 ? (
        <div className="panel flex flex-col items-center gap-4 p-10 text-center">
          <p className="text-5xl">🦉</p>
          <p>{say("No quizzes yet. Try the sample, or write your own.")}</p>
          <div className="flex flex-wrap justify-center gap-3">
            <Button onClick={addSample} disabled={busy === "sample"}>
              {say("Add the sample quiz")}
            </Button>
            <Button variant="ghost" onClick={newQuiz} disabled={busy === "new"}>
              {say("+ New quiz")}
            </Button>
          </div>
        </div>
      ) : (
        <ul className="grid gap-4 sm:grid-cols-2 lg:grid-cols-3">
          {quizzes.map((q) => {
            const count = q.questions[0]?.count ?? 0;
            return (
              <li key={q.id} className="frame flex flex-col gap-3 bg-door-800 p-5">
                <Link href={`/admin/quiz/${q.id}`} className="group">
                  <h3 className="text-xl font-bold group-hover:text-accent">{q.title}</h3>
                  <p className="text-sm text-cream/60">
                    {count} {say("questions ·")} {new Date(q.updated_at).toLocaleDateString(locale())}
                  </p>
                  {q.description && <p className="mt-1 line-clamp-2 text-sm text-cream/80">{q.description}</p>}
                </Link>
                <div className="mt-auto flex flex-wrap gap-1.5">
                  <Button size="sm" variant="success" onClick={() => host(q.id)} disabled={!count || busy === `play-${q.id}`}>
                    {say("▶ Open a game")}
                  </Button>
                  <Link href={`/admin/quiz/${q.id}`}>
                    <Button size="sm" variant="secondary">{say("Edit")}</Button>
                  </Link>
                  <Button size="sm" variant="ghost" className="px-2!" onClick={() => duplicate(q.id)} disabled={busy === `dup-${q.id}`} title={say("Duplicate")}>
                    ⧉
                  </Button>
                  <Button size="sm" variant="ghost" className="px-2!" onClick={() => download(q.id)} disabled={busy === `exp-${q.id}`} title={say("Download as JSON")}>
                    ⬇
                  </Button>
                  <Button size="sm" variant="ghost" className="px-2!" onClick={() => remove(q)} disabled={busy === `del-${q.id}`} title={say("Delete")}>
                    🗑
                  </Button>
                </div>
              </li>
            );
          })}
        </ul>
      )}
    </div>
  );
}
