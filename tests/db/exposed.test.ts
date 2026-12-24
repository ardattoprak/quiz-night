import { beforeAll, expect, it } from "vitest";
import { TestDb, type TestUser } from "./harness";

// The same rules must hold on a project created with "Automatically expose
// new tables" turned on, where Supabase grants everything to the API roles.

let t: TestDb;
let host: TestUser;

beforeAll(async () => {
  t = await TestDb.create({ exposeByDefault: true });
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

it("keeps the same protections when tables are exposed by default", async () => {
  const [quiz] = await t.as<{ id: string }>(host, "insert into quizzes (title) values ('Sample') returning id");
  await t.as(host, `insert into questions (quiz_id, text, options, correct_index) values ($1, 'Q', '["a","b"]', 1)`, [quiz.id]);
  const game = await t.rpc<{ id: string; pin: string }>(host, "create_game", [quiz.id, "individual"]);

  expect(await errorOf(t.asAnon("select * from games"))).toMatch(/permission denied/);
  expect(await errorOf(t.asAnon("select public.peek_game($1)", [game.pin]))).toMatch(/permission denied/);

  const player = await t.user(true);
  await t.rpc(player, "join_game", [game.pin, "Ege", "🍕"]);
  expect(await t.as(player, "select * from questions")).toHaveLength(0);
  expect(await errorOf(t.as(player, "insert into players (game_id, user_id, nickname) values ($1, $2, 'x')", [game.id, player.id]))).toMatch(/permission denied/);
  expect(await errorOf(t.as(player, "update games set phase = 'podium' where id = $1", [game.id]))).toMatch(/permission denied/);
  const [g] = await t.admin<{ phase: string }>("select phase from games where id = $1", [game.id]);
  expect(g.phase).toBe("lobby");

  await t.rpc(host, "start_question", [game.id]);
  await t.admin("update games set answers_open_at = now() - interval '1 second', answers_close_at = now() + interval '19 seconds' where id = $1", [game.id]);
  await t.rpc(player, "submit_answer", [game.id, 1]);
  expect(await t.as(player, "select * from answers")).toHaveLength(0);
});
