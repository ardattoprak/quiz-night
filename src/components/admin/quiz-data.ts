import type { SupabaseClient } from "@supabase/supabase-js";
import type { QuizFileData } from "@/core/quiz-io";
import type { Question, Quiz } from "@/core/types";

export const NEW_QUESTION = {
  text: "",
  media_type: "none" as const,
  options: ["", "", "", ""],
  options_en: ["", "", "", ""],
  correct_index: 0,
  time_limit_sec: 20,
  host_note: "",
};

export async function loadQuiz(client: SupabaseClient, quizId: string) {
  const [quiz, questions] = await Promise.all([
    client.from("quizzes").select("*").eq("id", quizId).single(),
    client.from("questions").select("*").eq("quiz_id", quizId).order("position").order("created_at"),
  ]);
  if (quiz.error) throw quiz.error;
  if (questions.error) throw questions.error;
  return { quiz: quiz.data as Quiz, questions: questions.data as Question[] };
}

/** Creates a quiz with its questions from an exported file (also used to duplicate). */
export async function createQuizFromFile(client: SupabaseClient, file: QuizFileData, title = file.title): Promise<string> {
  const { data: quiz, error } = await client
    .from("quizzes")
    .insert({ title, description: file.description, music_url: file.music_url })
    .select("id")
    .single();
  if (error) throw error;
  if (file.questions.length) {
    const { error: qErr } = await client
      .from("questions")
      .insert(file.questions.map((q, position) => ({ ...q, quiz_id: quiz.id, position })));
    if (qErr) throw qErr;
  }
  return quiz.id as string;
}

export function downloadJson(filename: string, data: unknown) {
  const blob = new Blob([JSON.stringify(data, null, 2)], { type: "application/json" });
  const url = URL.createObjectURL(blob);
  const a = document.createElement("a");
  a.href = url;
  a.download = filename;
  a.click();
  setTimeout(() => URL.revokeObjectURL(url), 1000);
}

export function slug(text: string) {
  return (
    text
      .toLocaleLowerCase("tr")
      .replace(/[çğıöşü]/g, (c) => ({ ç: "c", ğ: "g", ı: "i", ö: "o", ş: "s", ü: "u" })[c] ?? c)
      .replace(/[^a-z0-9]+/g, "-")
      .replace(/^-|-$/g, "") || "quiz"
  );
}
