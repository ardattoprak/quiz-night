import { z } from "zod";
import type { Question, Quiz } from "./types";
import { translate } from "./i18n";

// A quiz set as a JSON file, for backup and for moving sets between
// accounts. Uploaded media stays referenced by its URL.

const QuestionFile = z
  .object({
    text: z.string().max(300),
    media_type: z.enum(["none", "image_upload", "image_url", "video_upload", "youtube"]),
    media_url: z.string().max(2000).nullable(),
    youtube_id: z.string().max(20).nullable(),
    youtube_start: z.number().min(0).nullable(),
    youtube_end: z.number().min(0).nullable(),
    media_duration_sec: z.number().min(0).max(600).nullable(),
    time_limit_sec: z.number().int().min(5).max(240),
    options: z.array(z.string().max(120)).min(2).max(4),
    options_en: z.array(z.string().max(120)).max(4).nullable().default(null),
    correct_index: z.number().int().min(0),
    host_note: z.string().max(1000).default(""),
    reveal_media_type: z.enum(["none", "image_upload", "image_url", "video_upload", "youtube"]).default("none"),
    reveal_media_url: z.string().max(2000).nullable().default(null),
    reveal_youtube_id: z.string().max(20).nullable().default(null),
    reveal_youtube_start: z.number().min(0).nullable().default(null),
    reveal_youtube_end: z.number().min(0).nullable().default(null),
    reveal_media_duration_sec: z.number().min(0).max(600).nullable().default(null),
  })
  .refine((q) => q.correct_index < q.options.length, {
    message: "The correct answer must be one of the answers",
    path: ["correct_index"],
  });

export const QuizFile = z.object({
  format: z.literal("quiz-night"),
  version: z.literal(1),
  title: z.string().min(1).max(120),
  description: z.string().max(500).default(""),
  music_url: z.string().max(2000).nullable().default(null),
  questions: z.array(QuestionFile),
});

export type QuizFileData = z.infer<typeof QuizFile>;
export type QuestionFileData = z.infer<typeof QuestionFile>;

export function exportQuiz(quiz: Quiz, questions: Question[]): QuizFileData {
  return {
    format: "quiz-night",
    version: 1,
    title: quiz.title,
    description: quiz.description,
    music_url: quiz.music_url,
    questions: [...questions]
      .sort((a, b) => a.position - b.position)
      .map((q) => ({
        text: q.text,
        media_type: q.media_type,
        media_url: q.media_url,
        youtube_id: q.youtube_id,
        youtube_start: q.youtube_start,
        youtube_end: q.youtube_end,
        media_duration_sec: q.media_duration_sec,
        time_limit_sec: q.time_limit_sec,
        options: q.options,
        options_en: q.options_en,
        correct_index: q.correct_index,
        host_note: q.host_note,
        reveal_media_type: q.reveal_media_type,
        reveal_media_url: q.reveal_media_url,
        reveal_youtube_id: q.reveal_youtube_id,
        reveal_youtube_start: q.reveal_youtube_start,
        reveal_youtube_end: q.reveal_youtube_end,
        reveal_media_duration_sec: q.reveal_media_duration_sec,
      })),
  };
}

/** Parses an imported file; throws an Error with a readable reason. */
export function parseQuizFile(data: unknown): QuizFileData {
  const result = QuizFile.safeParse(data);
  if (!result.success) {
    const issue = result.error.issues[0];
    const where = issue.path.length ? ` (${issue.path.join(".")})` : "";
    throw new Error(translate("Not a valid quiz file{where}: {reason}", { where, reason: translate(issue.message) }));
  }
  return result.data;
}
