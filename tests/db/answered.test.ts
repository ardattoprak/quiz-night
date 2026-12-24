import { expect, it } from "vitest";
import { TestDb } from "./harness";

type Game = { id: string; pin: string; answered_by: string[]; answered_count: number; phase: string };

it("tells players who has answered, and only that, until the reveal", async () => {
  const t = await TestDb.create();
  const host = await t.user(false);
  const [quiz] = await t.as<{ id: string }>(host, "insert into quizzes (title) values ('Pencere') returning id");
  for (const i of [0, 1]) {
    await t.as(host, `insert into questions (quiz_id, position, text, options, correct_index) values ($1, $2, 'S', '["a","b"]', 0)`, [quiz.id, i]);
  }
  const game = await t.rpc<Game>(host, "create_game", [quiz.id, "individual"]);
  const [first, second] = await Promise.all([t.user(true), t.user(true)]);
  const p1 = await t.rpc<{ id: string }>(first, "join_game", [game.pin, "Ege", "frog"]);
  const p2 = await t.rpc<{ id: string }>(second, "join_game", [game.pin, "Mert", "owl"]);
  const seen = async () => (await t.as<Game>(second, "select * from games where id = $1", [game.id]))[0];
  const open = () =>
    t.admin(
      `update games set starts_at = now() - interval '6 seconds', answers_open_at = clock_timestamp() - interval '1 second',
         answers_close_at = clock_timestamp() + interval '20 seconds' where id = $1`,
      [game.id],
    );

  expect((await seen()).answered_by).toEqual([]);
  await t.rpc(host, "start_question", [game.id]);
  await open();
  expect((await seen()).answered_by).toEqual([]);

  await t.rpc(first, "submit_answer", [game.id, 1]);
  const during = await seen();
  expect(during.answered_by).toEqual([p1.id]);
  expect(during.answered_count).toBe(1);
  // The choice itself stays with the host.
  expect(during).toMatchObject({ reveal: null });
  expect(await t.as(second, "select * from answers where game_id = $1", [game.id])).toEqual([]);

  await t.rpc(second, "submit_answer", [game.id, 0]);
  expect((await seen()).answered_by).toEqual([p1.id, p2.id]);
  await t.rpc(host, "reveal_question", [game.id]);
  expect((await seen()).answered_by).toEqual([p1.id, p2.id]);

  // The next question starts dark; cancelling it brings the one before back.
  await t.rpc(host, "start_question", [game.id]);
  expect((await seen()).answered_by).toEqual([]);
  await open();
  await t.rpc(second, "submit_answer", [game.id, 0]);
  expect((await seen()).answered_by).toEqual([p2.id]);
  await t.rpc(host, "go_back", [game.id]);
  expect(await seen()).toMatchObject({ phase: "reveal", answered_by: [p1.id, p2.id] });
});
