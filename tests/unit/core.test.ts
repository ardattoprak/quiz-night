import { describe, expect, it } from "vitest";
import { answerPoints, teamAverage } from "@/core/scoring";
import { hasMoved, questionStage } from "@/core/stage";
import { estimateOffset, measureOffset } from "@/core/clock";
import { standings } from "@/core/ranking";
import { parseYouTube } from "@/core/youtube";
import { errorMessage, isUnreachable } from "@/core/errors";
import { exportQuiz, parseQuizFile } from "@/core/quiz-io";
import { localizedOptions, type Question, type Quiz } from "@/core/types";

describe("answerPoints", () => {
  it("gives 1000 instantly, 500 at the buzzer, and clamps", () => {
    expect(answerPoints(0, 20_000)).toBe(1000);
    expect(answerPoints(10_000, 20_000)).toBe(750);
    expect(answerPoints(20_000, 20_000)).toBe(500);
    expect(answerPoints(30_000, 20_000)).toBe(500);
    expect(answerPoints(-5, 20_000)).toBe(1000);
    expect(answerPoints(100, 0)).toBe(0);
  });
});

describe("a step whose reply got lost", () => {
  const at = { phase: "question", current_index: 3, proof_started_at: null } as const;

  it("counts as done once the game left the screen", () => {
    expect(hasMoved(at, { ...at })).toBe(false);
    expect(hasMoved(at, { ...at, phase: "reveal" })).toBe(true);
    expect(hasMoved({ ...at, phase: "leaderboard" }, { ...at, current_index: 4 })).toBe(true);
    expect(hasMoved({ ...at, phase: "reveal" }, { ...at, phase: "reveal", proof_started_at: "2026-01-01T00:00:00+00:00" })).toBe(true);
  });

  it("is told apart from a step the server refused", () => {
    expect(isUnreachable({ message: "TypeError: Failed to fetch", code: "" })).toBe(true);
    expect(isUnreachable({ message: "BAD_PHASE", code: "P0001" })).toBe(false);
    expect(isUnreachable({ message: "permission denied", code: "42501" })).toBe(false);
  });
});

describe("teamAverage", () => {
  it("averages members and counts silence as zero", () => {
    expect(teamAverage([1000, 0])).toBe(500);
    expect(teamAverage([900, 801, 0])).toBe(567);
    expect(teamAverage([])).toBe(0);
  });
});

describe("questionStage", () => {
  const base = Date.parse("2026-11-08T20:00:00Z");
  const game = {
    starts_at: new Date(base).toISOString(),
    answers_open_at: new Date(base + 12_000).toISOString(),
    answers_close_at: new Date(base + 32_000).toISOString(),
  };
  it("walks countdown → media → answering → closed", () => {
    expect(questionStage(game, base - 3000)).toMatchObject({ stage: "countdown", msLeft: 3000 });
    expect(questionStage(game, base + 2000)).toMatchObject({ stage: "media", msLeft: 10_000 });
    expect(questionStage(game, base + 17_000)).toMatchObject({ stage: "answering", msLeft: 15_000, fractionLeft: 0.75 });
    expect(questionStage(game, base + 32_000).stage).toBe("closed");
  });
  it("treats missing timestamps as closed", () => {
    expect(questionStage({ starts_at: null, answers_open_at: null, answers_close_at: null }, base).stage).toBe("closed");
  });
});

describe("clock offset", () => {
  it("uses the round-trip midpoint and ignores slow samples", () => {
    const offset = estimateOffset([
      { sentAt: 0, receivedAt: 100, serverMs: 1050 }, // 1000
      { sentAt: 200, receivedAt: 280, serverMs: 1240 }, // 1000
      { sentAt: 400, receivedAt: 2400, serverMs: 5000 }, // slow, ignored
      { sentAt: 3000, receivedAt: 3120, serverMs: 4062 }, // 1002
    ]);
    expect(offset).toBe(1000);
  });
  it("measures against a fake server", async () => {
    let t = 0;
    const now = () => (t += 10);
    const offset = await measureOffset(async () => t + 5 + 2000, 4, now);
    expect(offset).toBe(2000);
  });
});

describe("standings", () => {
  it("shares ranks on ties and recovers the previous rank", () => {
    const s = standings(
      [
        { id: "a", name: "Mert", score: 1500 },
        { id: "b", name: "Defne", score: 1800 },
        { id: "c", name: "Ege", score: 1500 },
      ],
      { a: 900, b: 0, c: 0 },
    );
    expect(s.map((x) => [x.id, x.rank, x.prevRank])).toEqual([
      ["b", 1, 1],
      ["c", 2, 2],
      ["a", 2, 3],
    ]);
  });
});

describe("parseYouTube", () => {
  it.each([
    ["https://www.youtube.com/watch?v=dQw4w9WgXcQ&t=1m5s", "dQw4w9WgXcQ", 65],
    ["https://youtu.be/dQw4w9WgXcQ?t=42", "dQw4w9WgXcQ", 42],
    ["youtube.com/shorts/dQw4w9WgXcQ", "dQw4w9WgXcQ", null],
    ["https://www.youtube.com/embed/dQw4w9WgXcQ?start=7", "dQw4w9WgXcQ", 7],
    ["dQw4w9WgXcQ", "dQw4w9WgXcQ", null],
  ])("%s", (url, id, start) => {
    expect(parseYouTube(url)).toEqual({ id, start });
  });
  it("rejects other links", () => {
    expect(parseYouTube("https://vimeo.com/123")).toBeNull();
    expect(parseYouTube("not a link")).toBeNull();
  });
});

describe("errorMessage", () => {
  it("explains an unreachable server instead of showing the browser's own text", () => {
    for (const text of ["TypeError: Failed to fetch", "NetworkError when attempting to fetch resource.", "Load failed"]) {
      expect(errorMessage(new Error(text))).toMatch(/server cannot be reached/);
    }
    // Hooks keep only the text of an error.
    expect(errorMessage("TypeError: Failed to fetch")).toMatch(/server cannot be reached/);
  });

  it("translates database codes", () => {
    expect(errorMessage({ message: "NICKNAME_TAKEN" })).toBe("This name is taken; try another one.");
    expect(errorMessage(new Error("boom"))).toBe("boom");
  });
});

describe("quiz files", () => {
  const quiz: Quiz = {
    id: "q", owner_id: "o", title: "Sample", description: "", music_url: null, created_at: "", updated_at: "",
  };
  const question = (position: number, text: string): Question => ({
    id: text, quiz_id: "q", position, text, media_type: "youtube", media_url: "https://youtu.be/dQw4w9WgXcQ",
    storage_path: null, youtube_id: "dQw4w9WgXcQ", youtube_start: 3, youtube_end: 13, media_duration_sec: 10,
    time_limit_sec: 20, options: ["a", "b", "c"], options_en: ["A", "", "C"], correct_index: 2, host_note: "", created_at: "", updated_at: "",
    reveal_media_type: "youtube", reveal_media_url: "https://youtu.be/dQw4w9WgXcQ", reveal_storage_path: null, reveal_youtube_id: "dQw4w9WgXcQ",
    reveal_youtube_start: 13, reveal_youtube_end: 20, reveal_media_duration_sec: 7,
  });

  it("round-trips in question order", () => {
    const file = exportQuiz(quiz, [question(1, "second"), question(0, "first")]);
    const parsed = parseQuizFile(JSON.parse(JSON.stringify(file)));
    expect(parsed.questions.map((q) => q.text)).toEqual(["first", "second"]);
    expect(parsed.questions[0].youtube_end).toBe(13);
    expect(parsed.questions[0].options_en).toEqual(["A", "", "C"]);
    expect(parsed.questions[0].reveal_media_duration_sec).toBe(7);
  });

  it("reads older files without English options or proof clips", () => {
    const old = JSON.parse(JSON.stringify(exportQuiz(quiz, [question(0, "x")])));
    for (const k of Object.keys(old.questions[0])) if (k === "options_en" || k.startsWith("reveal_")) delete old.questions[0][k];
    const q = parseQuizFile(old).questions[0];
    expect(q.options_en).toBeNull();
    expect(q.reveal_media_type).toBe("none");
  });

  it("explains what is wrong", () => {
    const bad = { ...exportQuiz(quiz, [question(0, "x")]) };
    bad.questions[0].correct_index = 5;
    expect(() => parseQuizFile(bad)).toThrow(/questions\.0\.correct_index/);
    expect(() => parseQuizFile({ format: "kahoot" })).toThrow(/Not a valid quiz file/);
  });
});

describe("localizedOptions", () => {
  it("shows English where given and falls back to Turkish", () => {
    expect(localizedOptions(["Kivi", "Muz"], ["Kiwi", " "], "en")).toEqual(["Kiwi", "Muz"]);
    expect(localizedOptions(["Kivi", "Muz"], ["Kiwi", "Banana"], "tr")).toEqual(["Kivi", "Muz"]);
    expect(localizedOptions(["Kivi"], null, "en")).toEqual(["Kivi"]);
  });
});
