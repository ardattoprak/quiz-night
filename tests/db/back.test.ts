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

type Game = {
  id: string;
  pin: string;
  phase: string;
  current_index: number;
  current_question_id: string | null;
  reveal: { question_id: string; results: Record<string, { p: number }>; team_points: Record<string, number> | null } | null;
};

async function openAnswers(gameId: string) {
  await t.admin(
    `update games set starts_at = now() - interval '6 seconds', answers_open_at = clock_timestamp() - interval '1 second',
       answers_close_at = clock_timestamp() + interval '20 seconds' where id = $1`,
    [gameId],
  );
}

const score = async (playerId: string) => (await t.admin<{ score: number }>("select score from players where id = $1", [playerId]))[0].score;
const teamScore = async (teamId: string) => (await t.admin<{ score: number }>("select score from teams where id = $1", [teamId]))[0].score;

it("steps back through every screen, giving back points and cancelling questions", async () => {
  const [quiz] = await t.as<{ id: string }>(host, "insert into quizzes (title) values ('Back') returning id");
  for (const [i, text] of ["Bir", "İki"].entries()) {
    await t.as(host, `insert into questions (quiz_id, position, text, options, correct_index) values ($1, $2, $3, '["a","b"]', 0)`, [quiz.id, i, text]);
  }
  const game = await t.rpc<Game>(host, "create_game", [quiz.id, "team"]);
  const [team] = await t.as<{ id: string }>(host, `insert into teams (game_id, name, color) values ($1, 'Lobsters', '#f00') returning id`, [game.id]);
  const user = await t.user(true);
  const player = await t.rpc<{ id: string }>(user, "join_game", [game.pin, "Ege", "frog"]);
  expect(await errorOf(t.rpc(host, "go_back", [game.id]))).toBe("BAD_PHASE");

  // Question 1, answered and revealed.
  const q1 = await t.rpc<Game>(host, "start_question", [game.id]);
  await openAnswers(game.id);
  await t.rpc(user, "submit_answer", [game.id, 0]);
  await t.rpc(host, "reveal_question", [game.id]);
  const s1 = await score(player.id);
  expect(s1).toBeGreaterThan(900);
  expect(await teamScore(team.id)).toBe(s1);

  // Question 2, answered and revealed, then the leaderboard and the podium.
  await t.rpc(host, "start_question", [game.id]);
  await openAnswers(game.id);
  await t.rpc(user, "submit_answer", [game.id, 0]);
  await t.rpc(host, "reveal_question", [game.id]);
  await t.rpc(host, "show_leaderboard", [game.id]);
  await t.rpc(host, "show_podium", [game.id]);
  await t.rpc(host, "end_game", [game.id]);
  const total = await score(player.id);
  expect(total).toBeGreaterThan(s1);

  const back = async () => (await t.rpc<Game>(host, "go_back", [game.id])).phase;
  expect(await back()).toBe("podium");
  expect(await back()).toBe("leaderboard");
  expect(await back()).toBe("reveal");

  // Un-revealing gives the points back; revealing again awards the same.
  expect(await back()).toBe("question");
  expect(await score(player.id)).toBe(s1);
  expect(await teamScore(team.id)).toBe(s1);
  await t.rpc(host, "reveal_question", [game.id]);
  expect(await score(player.id)).toBe(total);
  expect(await back()).toBe("question");

  // Cancelling question 2 deletes its answers and shows question 1's results again.
  const prev = await t.rpc<Game>(host, "go_back", [game.id]);
  expect(prev).toMatchObject({ phase: "reveal", current_index: 0, current_question_id: q1.current_question_id });
  expect(prev.reveal?.question_id).toBe(q1.current_question_id);
  expect(prev.reveal?.results[player.id].p).toBe(s1);
  expect(prev.reveal?.team_points?.[team.id]).toBe(s1);
  expect(await t.admin("select id from answers where game_id = $1", [game.id])).toHaveLength(1);

  // Question 2 can then run again from scratch.
  await t.rpc(host, "start_question", [game.id]);
  await openAnswers(game.id);
  await t.rpc(user, "submit_answer", [game.id, 1]);

  // All the way back to the lobby.
  expect(await back()).toBe("reveal");
  expect(await back()).toBe("question");
  expect(await score(player.id)).toBe(0);
  const lobby = await t.rpc<Game>(host, "go_back", [game.id]);
  expect(lobby).toMatchObject({ phase: "lobby", current_index: -1, current_question_id: null });
  expect(await t.admin("select id from answers where game_id = $1", [game.id])).toHaveLength(0);
  expect(await errorOf(t.rpc(user, "go_back", [game.id]))).toBe("NOT_HOST");
});

it("keeps a player's photo as an avatar for later games", async () => {
  const user = await t.user(true);
  const photo = "data:image/jpeg;base64,/9j/4AAQSkZJRgABAQ==";
  const a = await t.rpc<{ id: string; label: string; image_url: string; uploaded_by: string }>(user, "add_photo_avatar", ["Ben", photo]);
  expect(a).toMatchObject({ label: "Ben", image_url: photo, uploaded_by: user.id });
  expect(a.id).toMatch(/^photo-[0-9a-f]{10}$/);
  expect(await t.as(user, "select id from avatars where id = $1", [a.id])).toHaveLength(1);

  expect(await errorOf(t.rpc(user, "add_photo_avatar", ["x", "https://evil.example/x.jpg"]))).toBe("BAD_PHOTO");
  expect(await errorOf(t.rpc(user, "add_photo_avatar", ["x", `data:image/jpeg;base64,${"A".repeat(130000)}`]))).toBe("BAD_PHOTO");
  for (let i = 0; i < 4; i++) await t.rpc(user, "add_photo_avatar", ["", photo]);
  expect(await errorOf(t.rpc(user, "add_photo_avatar", ["", photo]))).toBe("TOO_MANY_PHOTOS");
  expect(await errorOf(t.asAnon(`select public.add_photo_avatar('x', '${photo}')`))).toMatch(/permission denied/);

  // A player can still not edit avatars directly.
  expect(await t.as(user, "update avatars set label = 'hacked' where id = $1 returning id", [a.id])).toHaveLength(0);
});
