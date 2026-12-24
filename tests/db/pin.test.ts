import { beforeEach, expect, it } from "vitest";
import { TestDb, type TestUser } from "./harness";

const PHOTO = "data:image/jpeg;base64,/9j/4AAQSkZJRgABAQ==";

let t: TestDb;
let host: TestUser;
let game: { id: string; pin: string };

async function errorOf(p: Promise<unknown>) {
  try {
    await p;
  } catch (e) {
    return (e as Error).message;
  }
  return "no error";
}
const photos = async (u: TestUser, pin: string) =>
  (await t.as<{ id: string }>(u, "select id from public.list_avatars($1) where uploaded_by is not null", [pin])).length;

beforeEach(async () => {
  t = await TestDb.create();
  host = await t.user(false);
  const [quiz] = await t.as<{ id: string }>(host, "insert into quizzes (title) values ('PIN') returning id");
  await t.as(host, `insert into questions (quiz_id, text, options, correct_index) values ($1, 'Q', '["a","b"]', 1)`, [quiz.id]);
  game = await t.rpc(host, "create_game", [quiz.id, "individual"]);
});

it("shows players' photos only to the host, their owner and whoever has the PIN", async () => {
  const [owner, friend, stranger] = await Promise.all([t.user(true), t.user(true), t.user(true)]);
  await t.rpc(owner, "add_photo_avatar", ["Ben", PHOTO]);
  const direct = async (u: TestUser) => (await t.as(u, "select id from avatars where uploaded_by is not null")).length;

  expect(await direct(owner)).toBe(1);
  expect(await direct(host)).toBe(1);
  expect(await direct(friend)).toBe(0);
  expect(await direct(stranger)).toBe(0);
  // Still the pictures the app ships with, for everyone.
  expect((await t.as(stranger, "select id from avatars")).length).toBeGreaterThan(5);

  expect(await photos(friend, game.pin)).toBe(1);
  expect(await photos(stranger, "000000x")).toBe(0);
  expect(await t.as(stranger, "select * from public.list_avatars('000000x')")).toHaveLength(0);
  expect(await errorOf(t.asAnon("select * from public.list_avatars($1)", [game.pin]))).toMatch(/permission denied/);

  // After the game only those who played still see each other's photos.
  await t.rpc(friend, "join_game", [game.pin, "Ege", "frog"]);
  await t.admin("update games set phase = 'ended' where id = $1", [game.id]);
  expect(await photos(friend, game.pin)).toBe(1);
  expect(await photos(stranger, game.pin)).toBe(0);
  await t.admin("update players set is_kicked = true");
  expect(await photos(friend, game.pin)).toBe(0);
});

it("stops a session that keeps guessing PINs, on every way in", async () => {
  const guesser = await t.user(true);
  for (let i = 0; i < 20; i++) {
    if (i % 3 === 0) expect((await t.rpc<{ peek_game: unknown }>(guesser, "peek_game", [`bad${i}`])).peek_game).toBeNull();
    else if (i % 3 === 1) expect((await t.rpc<{ id: string | null }>(guesser, "join_game", [`bad${i}`, "X", "owl"])).id).toBeNull();
    else expect(await photos(guesser, `bad${i}`)).toBe(0);
  }
  // Even the right PIN has to wait now.
  expect(await errorOf(t.rpc(guesser, "peek_game", [game.pin]))).toBe("TOO_MANY_TRIES");
  expect(await errorOf(t.rpc(guesser, "join_game", [game.pin, "X", "owl"]))).toBe("TOO_MANY_TRIES");
  expect(await errorOf(photos(guesser, game.pin))).toBe("TOO_MANY_TRIES");
  // Others are not affected, and the wait ends.
  const friend = await t.user(true);
  expect((await t.rpc<{ id: string }>(friend, "join_game", [game.pin, "Ege", "frog"])).id).toBeTruthy();
  await t.admin("update private.pin_misses set missed_at = now() - interval '11 minutes'");
  expect((await t.rpc<{ peek_game: { id: string } }>(guesser, "peek_game", [game.pin])).peek_game.id).toBe(game.id);
});

it("keeps the list of misses out of reach and small", async () => {
  const user = await t.user(true);
  await t.rpc(user, "peek_game", ["nope"]);
  expect(await errorOf(t.as(user, "select * from private.pin_misses"))).toMatch(/permission denied/);
  expect(await errorOf(t.as(user, "select private.game_by_pin('x')"))).toMatch(/permission denied/);
  await t.admin("update private.pin_misses set missed_at = now() - interval '2 days'");
  await t.rpc(user, "peek_game", ["nope"]);
  expect(await t.admin("select * from private.pin_misses")).toHaveLength(1);
});
