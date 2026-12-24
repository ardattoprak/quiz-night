import { existsSync, readFileSync } from "node:fs";
import { expect, it } from "vitest";
import { LANGS } from "@/core/i18n";
import { parseQuizFile } from "@/core/quiz-io";

it.each(LANGS)("ships a sample quiz that can be imported (%s)", (lang) => {
  const quiz = parseQuizFile(JSON.parse(readFileSync(`public/samples/quiz.${lang}.json`, "utf8")));
  expect(quiz.questions).toHaveLength(10);
  for (const q of quiz.questions) {
    expect(q.text).not.toBe("");
    expect(new Set(q.options).size).toBe(4);
    for (const url of [q.media_url, q.reveal_media_url]) if (url?.startsWith("/")) expect(existsSync(`public${url}`)).toBe(true);
  }
});
