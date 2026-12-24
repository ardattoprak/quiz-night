"use client";

import { useCallback, useEffect, useRef, useState } from "react";
import Link from "next/link";
import { useParams, useRouter } from "next/navigation";
import {
  DndContext,
  KeyboardSensor,
  PointerSensor,
  closestCenter,
  useSensor,
  useSensors,
  type DragEndEvent,
} from "@dnd-kit/core";
import { SortableContext, arrayMove, sortableKeyboardCoordinates, useSortable, verticalListSortingStrategy } from "@dnd-kit/sortable";
import { CSS } from "@dnd-kit/utilities";
import { errorMessage } from "@/core/errors";
import { hasProof, type Game, type Question, type Quiz } from "@/core/types";
import { rpc } from "@/lib/supabase";
import { Button, Notice, Spinner } from "@/components/ui";
import { OptionGrid } from "@/components/game/OptionGrid";
import { QuestionMedia } from "@/components/game/QuestionMedia";
import { useAdmin } from "./AdminGate";
import { QuestionForm, questionProblems, type QuestionPatch } from "./QuestionForm";
import { NEW_QUESTION, loadQuiz } from "./quiz-data";
import { useSay } from "@/lib/lang";

type SaveState = "saved" | "saving" | "error";

const MEDIA_ICON: Record<string, string> = {
  none: "📝",
  image_upload: "🖼️",
  image_url: "🖼️",
  video_upload: "🎬",
  youtube: "▶️",
};

export function QuizEditor() {
  const say = useSay();
  const { id: quizId } = useParams<{ id: string }>();
  const { client } = useAdmin();
  const router = useRouter();
  const [quiz, setQuiz] = useState<Quiz | null>(null);
  const [questions, setQuestions] = useState<Question[]>([]);
  const [selected, setSelected] = useState<string | null>(null);
  const [save, setSave] = useState<SaveState>("saved");
  const [error, setError] = useState<string | null>(null);
  const [preview, setPreview] = useState(false);
  const pending = useRef(new Map<string, { patch: Record<string, unknown>; timer: ReturnType<typeof setTimeout> }>());

  useEffect(() => {
    loadQuiz(client, quizId)
      .then(({ quiz, questions }) => {
        setQuiz(quiz);
        setQuestions(questions);
        setSelected(questions[0]?.id ?? null);
      })
      .catch((e) => setError(errorMessage(e)));
  }, [client, quizId]);

  const flush = useCallback(
    async (key: string) => {
      const entry = pending.current.get(key);
      if (!entry) return;
      clearTimeout(entry.timer);
      pending.current.delete(key);
      const [table, id] = key.split(":");
      setSave("saving");
      const { error } = await client.from(table).update(entry.patch).eq("id", id);
      if (error) {
        setSave("error");
        setError(errorMessage(error));
      } else if (pending.current.size === 0) {
        setSave("saved");
      }
    },
    [client],
  );

  /** Saves a few hundred ms after the last change to the same row. */
  const queue = useCallback(
    (table: "questions" | "quizzes", id: string, patch: Record<string, unknown>) => {
      const key = `${table}:${id}`;
      const prev = pending.current.get(key);
      if (prev) clearTimeout(prev.timer);
      setSave("saving");
      pending.current.set(key, { patch: { ...prev?.patch, ...patch }, timer: setTimeout(() => flush(key), 600) });
    },
    [flush],
  );

  // Save whatever is left when leaving the page.
  useEffect(() => {
    const map = pending.current;
    const onUnload = (e: BeforeUnloadEvent) => {
      if (map.size) e.preventDefault();
    };
    window.addEventListener("beforeunload", onUnload);
    return () => {
      window.removeEventListener("beforeunload", onUnload);
      [...map.keys()].forEach((k) => flush(k));
    };
  }, [flush]);

  const updateQuestion = (id: string, patch: QuestionPatch) => {
    setQuestions((list) => list.map((q) => (q.id === id ? { ...q, ...patch } : q)));
    queue("questions", id, patch);
  };

  const updateQuiz = (patch: Partial<Quiz>) => {
    setQuiz((q) => (q ? { ...q, ...patch } : q));
    // An empty title is only a moment while typing; the database refuses it.
    if (patch.title !== undefined && !patch.title.trim()) return;
    queue("quizzes", quizId, patch);
  };

  const persistOrder = async (list: Question[]) => {
    setSave("saving");
    try {
      await rpc(client, "reorder_questions", { p_quiz_id: quizId, p_ids: list.map((q) => q.id) });
      setSave("saved");
    } catch (e) {
      setSave("error");
      setError(errorMessage(e));
    }
  };

  const addQuestion = async (copyOf?: Question) => {
    setError(null);
    const base = copyOf
      ? {
          text: copyOf.text,
          media_type: copyOf.media_type,
          media_url: copyOf.media_url,
          storage_path: copyOf.storage_path,
          youtube_id: copyOf.youtube_id,
          youtube_start: copyOf.youtube_start,
          youtube_end: copyOf.youtube_end,
          media_duration_sec: copyOf.media_duration_sec,
          options: copyOf.options,
          options_en: copyOf.options_en,
          correct_index: copyOf.correct_index,
          reveal_media_type: copyOf.reveal_media_type,
          reveal_media_url: copyOf.reveal_media_url,
          reveal_storage_path: copyOf.reveal_storage_path,
          reveal_youtube_id: copyOf.reveal_youtube_id,
          reveal_youtube_start: copyOf.reveal_youtube_start,
          reveal_youtube_end: copyOf.reveal_youtube_end,
          reveal_media_duration_sec: copyOf.reveal_media_duration_sec,
          time_limit_sec: copyOf.time_limit_sec,
          host_note: copyOf.host_note,
        }
      : NEW_QUESTION;
    const { data, error } = await client
      .from("questions")
      .insert({ ...base, quiz_id: quizId, position: questions.length })
      .select("*")
      .single();
    if (error) {
      setError(errorMessage(error));
      return;
    }
    const q = data as Question;
    let list = [...questions, q];
    if (copyOf) {
      const at = questions.findIndex((x) => x.id === copyOf.id) + 1;
      list = [...questions.slice(0, at), q, ...questions.slice(at)];
      persistOrder(list);
    }
    setQuestions(list);
    setSelected(q.id);
  };

  const deleteQuestion = async (q: Question) => {
    if (!confirm(say("Delete this question?"))) return;
    const { error } = await client.from("questions").delete().eq("id", q.id);
    if (error) {
      setError(errorMessage(error));
      return;
    }
    const i = questions.findIndex((x) => x.id === q.id);
    const list = questions.filter((x) => x.id !== q.id);
    setQuestions(list);
    setSelected(list[Math.min(i, list.length - 1)]?.id ?? null);
    persistOrder(list);
  };

  const sensors = useSensors(
    useSensor(PointerSensor, { activationConstraint: { distance: 6 } }),
    useSensor(KeyboardSensor, { coordinateGetter: sortableKeyboardCoordinates }),
  );

  const onDragEnd = ({ active, over }: DragEndEvent) => {
    if (!over || active.id === over.id) return;
    const from = questions.findIndex((q) => q.id === active.id);
    const to = questions.findIndex((q) => q.id === over.id);
    const list = arrayMove(questions, from, to).map((q, position) => ({ ...q, position }));
    setQuestions(list);
    persistOrder(list);
  };

  const host = async () => {
    await Promise.all([...pending.current.keys()].map(flush));
    try {
      const game = await rpc<Game>(client, "create_game", { p_quiz_id: quizId, p_mode: "individual" });
      router.push(`/admin/game/${game.id}`);
    } catch (e) {
      setError(errorMessage(e));
    }
  };

  if (!quiz) {
    return error ? <Notice tone="error">{error}</Notice> : <Spinner />;
  }

  const current = questions.find((q) => q.id === selected) ?? null;
  const currentIndex = current ? questions.indexOf(current) : -1;

  return (
    <div className="flex flex-col gap-5">
      <div className="flex flex-wrap items-center gap-3">
        <Link href="/admin" className="text-cream/60 hover:text-cream">
          {say("← Quizzes")}
        </Link>
        <span className="flex-1" />
        <span className="text-sm text-cream/60" aria-live="polite">
          {save === "saving" ? say("Saving…") : save === "error" ? say("⚠ Not saved") : say("✓ Saved")}
        </span>
        <Button variant="success" onClick={host} disabled={!questions.length}>
          {say("▶ Open a game")}
        </Button>
      </div>

      <section className="frame grid gap-4 bg-door-800 p-4 sm:grid-cols-[2fr_3fr_auto] sm:items-end">
        <label className="flex flex-col gap-1">
          <span className="text-sm text-cream/70">{say("Quiz name")}</span>
          <input className="field text-xl font-bold" value={quiz.title} maxLength={120} onChange={(e) => updateQuiz({ title: e.target.value })} />
        </label>
        <label className="flex flex-col gap-1">
          <span className="text-sm text-cream/70">{say("Description")}</span>
          <input className="field" value={quiz.description} maxLength={500} onChange={(e) => updateQuiz({ description: e.target.value })} />
        </label>
        <MusicField client={client} quiz={quiz} onChange={(music_url) => updateQuiz({ music_url })} />
      </section>

      {error && <Notice tone="error">{error}</Notice>}

      <div className="grid grid-cols-[minmax(0,1fr)] gap-5 lg:grid-cols-[320px_minmax(0,1fr)]">
        <aside className="flex flex-col gap-2">
          <div className="panel flex flex-wrap gap-x-4 gap-y-1 px-3 py-2 text-sm">
            <span>
              <strong>{questions.length}</strong> {say("questions")}
            </span>
            <span title={say("Questions with an answer scene")}>
              🎬 <strong>{questions.filter(hasProof).length}</strong> {say("with proof")}
            </span>
            {questions.some((q) => questionProblems(q).length > 0) && (
              <span className="text-bad">
                ● <strong>{questions.filter((q) => questionProblems(q).length > 0).length}</strong> {say("incomplete")}
              </span>
            )}
          </div>
          <p className="text-xs text-cream/60">{say("Drag to reorder")}</p>
          <DndContext sensors={sensors} collisionDetection={closestCenter} onDragEnd={onDragEnd}>
            <SortableContext items={questions.map((q) => q.id)} strategy={verticalListSortingStrategy}>
              <ol className="flex flex-col gap-2">
                {questions.map((q, i) => (
                  <SortableItem key={q.id} question={q} index={i} active={q.id === selected} onSelect={() => setSelected(q.id)} />
                ))}
              </ol>
            </SortableContext>
          </DndContext>
          <Button variant="secondary" onClick={() => addQuestion()}>
            {say("+ Add question")}
          </Button>
        </aside>

        <section className="panel flex flex-col gap-4 p-4 sm:p-5">
          {current ? (
            <>
              <div className="flex flex-wrap items-center gap-2">
                <h2 className="flex-1 font-display text-2xl font-bold uppercase">{say("Question")} {currentIndex + 1}</h2>
                <Button size="sm" variant="ghost" onClick={() => setPreview((p) => !p)}>
                  {preview ? say("Edit") : say("👁 Player view")}
                </Button>
                <Button size="sm" variant="ghost" onClick={() => addQuestion(current)}>
                  {say("⧉ Duplicate")}
                </Button>
                <Button size="sm" variant="danger" onClick={() => deleteQuestion(current)}>
                  {say("Delete")}
                </Button>
              </div>
              {preview ? (
                <div className="flex flex-col gap-3 rounded-2xl bg-door-900 p-4">
                  <h3 className="text-center text-2xl font-bold">{current.text}</h3>
                  {current.media_type !== "none" && <QuestionMedia media={current} className="max-h-[40vh] min-h-40" />}
                  <OptionGrid options={current.options} mode="host" correctIndex={current.correct_index} />
                </div>
              ) : (
                <QuestionForm key={current.id} client={client} question={current} onChange={(p) => updateQuestion(current.id, p)} />
              )}
            </>
          ) : (
            <div className="flex flex-col items-center gap-4 py-16 text-center">
              <p className="text-5xl">🦉</p>
              <p>{say("Start by adding the first question.")}</p>
              <Button onClick={() => addQuestion()}>{say("+ Add question")}</Button>
            </div>
          )}
        </section>
      </div>
    </div>
  );
}

function SortableItem({ question: q, index, active, onSelect }: { question: Question; index: number; active: boolean; onSelect: () => void }) {
  const say = useSay();
  const { attributes, listeners, setNodeRef, transform, transition, isDragging } = useSortable({ id: q.id });
  const problems = questionProblems(q);
  return (
    <li
      ref={setNodeRef}
      style={{ transform: CSS.Transform.toString(transform), transition }}
      className={`flex items-center gap-2 rounded-xl border-2 p-2 ${active ? "border-frame bg-veil/10" : "border-transparent bg-veil/5"} ${isDragging ? "z-10 opacity-80 shadow-xl" : ""}`}
    >
      <button type="button" className="cursor-grab touch-none px-1 text-cream/40 hover:text-cream" aria-label={say("Move question {n}", { n: index + 1 })} {...attributes} {...listeners}>
        ⠿
      </button>
      <button type="button" onClick={onSelect} className="flex min-w-0 flex-1 items-center gap-2 text-left">
        <span className="w-6 text-center font-display text-lg font-bold text-cream/70">{index + 1}</span>
        <span aria-hidden>{MEDIA_ICON[q.media_type]}</span>
        <span className="min-w-0 flex-1 truncate">{q.text || <em className="text-cream/40">{say("No question text")}</em>}</span>
        {problems.length > 0 && (
          <span className="text-bad" title={problems.map((p) => say(p)).join(", ")} aria-label={say("Something is missing")}>
            ●
          </span>
        )}
        <span
          className={hasProof(q) ? "" : "opacity-25 grayscale"}
          title={hasProof(q) ? say("Has an answer scene") : say("No answer scene")}
          aria-label={hasProof(q) ? say("Has an answer scene") : say("No answer scene")}
        >
          🎬
        </span>
        <span className="text-xs text-cream/50">{q.time_limit_sec}s</span>
      </button>
    </li>
  );
}

function MusicField({ client, quiz, onChange }: { client: ReturnType<typeof useAdmin>["client"]; quiz: Quiz; onChange: (url: string | null) => void }) {
  const say = useSay();
  const [busy, setBusy] = useState(false);
  return (
    <div className="flex flex-col gap-1">
      <span className="text-sm text-cream/70">{say("Music (optional)")}</span>
      {quiz.music_url ? (
        <div className="flex items-center gap-2">
          <audio src={quiz.music_url} controls className="h-9 w-48" />
          <button type="button" className="text-sm text-cream/60 underline" onClick={() => onChange(null)}>
            {say("Remove")}
          </button>
        </div>
      ) : (
        <label className="field cursor-pointer text-sm text-cream/70 hover:border-frame" title={say("Plays in the lobby and during questions; without it the built-in music plays")}>
          {busy ? say("Loading…") : say("🎵 Choose an audio file")}
          <input
            type="file"
            accept="audio/*"
            className="hidden"
            disabled={busy}
            onChange={async (e) => {
              const f = e.target.files?.[0];
              e.target.value = "";
              if (!f) return;
              setBusy(true);
              const path = `${quiz.id}/music-${crypto.randomUUID()}.${f.name.split(".").pop() || "mp3"}`;
              const { error } = await client.storage.from("quiz-media").upload(path, f, { contentType: f.type });
              setBusy(false);
              if (!error) onChange(client.storage.from("quiz-media").getPublicUrl(path).data.publicUrl);
              else alert(errorMessage(error));
            }}
          />
        </label>
      )}
    </div>
  );
}
