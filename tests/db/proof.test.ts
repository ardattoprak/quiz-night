import { beforeAll, expect, it } from "vitest";
import { TestDb, type TestUser } from "./harness";

let t: TestDb;
let host: TestUser;

beforeAll(async () => {
  t = await TestDb.create();
  host = await t.user(false);
});

async function errorOf(p: Promise<unknown>) {
  try {
    await p;
  } catch (e) {
    return (e as Error).message;
  }
  return "no error";
}

type Game = { id: string; pin: string; phase: string; proof_started_at: string | null; current_question: { options_en: string[] | null }; reveal: { proof: { media_type: string; media_duration_sec: number } | null } };

it("carries English options, reveals and plays the proof clip, then clears it", async () => {
  const [quiz] = await t.as<{ id: string }>(host, "insert into quizzes (title) values ('Sample') returning id");
  await t.as(
    host,
    `insert into questions (quiz_id, position, text, options, options_en, correct_index, reveal_media_type, reveal_media_url, reveal_media_duration_sec)
     values ($1, 0, 'What does he say?', '["Daha fazla?","Merhaba"]', '["Any more?","Hello"]', 0, 'video_upload', 'https://x/proof.mp4', 12)`,
    [quiz.id],
  );
  await t.as(host, `insert into questions (quiz_id, position, text, options, correct_index) values ($1, 1, 'İkinci', '["a","b"]', 0)`, [quiz.id]);
  const game = await t.rpc<Game>(host, "create_game", [quiz.id, "individual"]);

  const started = await t.rpc<Game>(host, "start_question", [game.id]);
  expect(started.current_question.options_en).toEqual(["Any more?", "Hello"]);
  expect(JSON.stringify(started.current_question)).not.toContain("proof.mp4");
  expect(await errorOf(t.rpc(host, "show_proof", [game.id]))).toBe("NO_PROOF");

  const revealed = await t.rpc<Game>(host, "reveal_question", [game.id]);
  expect(revealed.reveal.proof).toMatchObject({ media_type: "video_upload", media_duration_sec: 12 });
  const shown = await t.rpc<Game>(host, "show_proof", [game.id]);
  expect(new Date(shown.proof_started_at!).getTime()).toBeGreaterThan(Date.now());

  const next = await t.rpc<Game>(host, "start_question", [game.id]);
  expect(next.proof_started_at).toBeNull();
  const revealed2 = await t.rpc<Game>(host, "reveal_question", [game.id]);
  expect(revealed2.reveal.proof).toBeNull();
  expect(await errorOf(t.rpc(host, "show_proof", [game.id]))).toBe("NO_PROOF");
});

it("gives every avatar to one player and tells joiners which are taken", async () => {
  const [quiz] = await t.as<{ id: string }>(host, "insert into quizzes (title) values ('Avatars') returning id");
  await t.as(host, `insert into questions (quiz_id, text, options, correct_index) values ($1, 'Q', '["a","b"]', 0)`, [quiz.id]);
  const game = await t.rpc<Game>(host, "create_game", [quiz.id, "individual"]);
  const a = await t.user(true);
  const b = await t.user(true);
  const first = await t.rpc<{ id: string }>(a, "join_game", [game.pin, "Elif", "fox"]);
  expect(await errorOf(t.rpc(b, "join_game", [game.pin, "Defne", "fox"]))).toBe("AVATAR_TAKEN");
  const peek = await t.rpc<{ peek_game: { taken_avatars: string[] } }>(b, "peek_game", [game.pin]);
  expect(peek.peek_game.taken_avatars).toEqual(["fox"]);
  // Re-joining with your own avatar is fine; a kicked player's avatar is free again.
  await t.rpc(a, "join_game", [game.pin, "Elif B.", "fox"]);
  await t.rpc(host, "kick_player", [first.id]);
  await t.rpc(b, "join_game", [game.pin, "Defne", "fox"]);
});
