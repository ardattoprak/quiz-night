import { beforeAll, expect, it } from "vitest";
import { SETUP, TestDb, type TestUser } from "./harness";

let t: TestDb;
let host: TestUser;
let stranger: TestUser;
let player: TestUser;

beforeAll(async () => {
  t = await TestDb.create();
  host = await t.user(false);
  stranger = await t.account();
  player = await t.user(true);
  await t.as(player, "insert into feedback (user_id, message) values ($1, 'Great')", [player.id]);
});

async function errorOf(p: Promise<unknown>) {
  try {
    await p;
  } catch (e) {
    return (e as Error).message;
  }
  return "no error";
}

const isAdmin = async (u: TestUser) => (await t.as<{ a: boolean }>(u, "select public.is_admin() as a"))[0].a;

it("counts only listed accounts as admins", async () => {
  expect(await isAdmin(host)).toBe(true);
  expect(await isAdmin(stranger)).toBe(false);
  expect(await isAdmin(player)).toBe(false);
  expect(await isAdmin({ ...host, anonymous: true })).toBe(false);
});

it("gives an account a stranger made no admin rights", async () => {
  expect(await errorOf(t.as(stranger, "insert into quizzes (owner_id, title) values ($1, 'x')", [stranger.id]))).toMatch(/row-level security/);
  expect(await errorOf(t.as(stranger, "insert into avatars (id, image_url) values ('bad', '/x.jpg')"))).toMatch(/row-level security/);
  expect(await t.as(stranger, "update avatars set label = 'x' returning id")).toHaveLength(0);
  expect(await t.as(stranger, "delete from avatars returning id")).toHaveLength(0);
  expect(await t.as(stranger, "delete from stickers returning id")).toHaveLength(0);
  expect(await t.as(stranger, "select id from feedback")).toHaveLength(0);
  expect(await t.as(stranger, "delete from feedback returning id")).toHaveLength(0);
  expect(await t.as(host, "select id from feedback")).toHaveLength(1);
});

it("keeps the admin list itself out of reach", async () => {
  for (const u of [stranger, player, host]) {
    expect(await errorOf(t.as(u, "select * from private.admins"))).toMatch(/permission denied/);
    expect(await errorOf(t.as(u, "insert into private.admins (user_id) values ($1)", [u.id]))).toMatch(/permission denied/);
  }
  expect(await errorOf(t.asAnon("select public.is_admin()"))).toMatch(/permission denied/);
});

/** Runs setup.sql on a project with these accounts and returns what the last line says. */
async function install(emails: (string | null)[]) {
  const db = await TestDb.create({ setup: false });
  for (const email of emails) await db.admin("insert into auth.users (id, email) values (gen_random_uuid(), $1)", [email]);
  const results = await db.db.exec(SETUP);
  return { db, says: (results.at(-1)!.rows[0] as { quiz_night: string }).quiz_night };
}
const hosts = async (db: TestDb) =>
  (await db.admin<{ email: string }>("select u.email from private.admins a join auth.users u on u.id = a.user_id order by 1")).map((r) => r.email);

it("makes the only account the host when it is installed", async () => {
  const { db, says } = await install([null, "me@example.com"]);
  expect(says).toBe("Ready. Host: me@example.com");
  expect(await hosts(db)).toEqual(["me@example.com"]);
  expect((await db.rpc<{ setup_status: unknown }>(await db.user(true), "setup_status")).setup_status).toEqual({ installed: true, host: true });
});

it("leaves the choice to the owner when there is no account, or more than one", async () => {
  const none = await install([]);
  expect(none.says).toMatch(/no host yet/);
  const player = await none.db.account(true);
  expect((await none.db.rpc<{ setup_status: unknown }>(player, "setup_status")).setup_status).toEqual({ installed: true, host: false });

  const { db, says } = await install(["me@example.com", "someone@example.com"]);
  expect(says).toMatch(/no host yet/);
  expect(await hosts(db)).toEqual([]);
  const add = async (email: string) => (await db.admin<{ add_host: string }>("select private.add_host($1)", [email]))[0].add_host;
  expect(await add("nobody@example.com")).toMatch(/No account has this e-mail/);
  expect(await add(" Me@Example.com ")).toMatch(/^Ready/);
  expect(await add("me@example.com")).toMatch(/^Ready/);
  expect(await hosts(db)).toEqual(["me@example.com"]);
  // Nobody can make themselves a host through the API.
  const stranger = await db.account();
  expect(await errorOf(db.as(stranger, "select private.add_host('someone@example.com')"))).toMatch(/permission denied/);
});

it("changes nothing when it is run a second time", async () => {
  const { db } = await install(["me@example.com"]);
  await db.admin("update avatars set label = 'Mine' where id = 'fox'");
  expect(await errorOf(db.db.exec(SETUP))).toMatch(/Nothing was changed/);
  await db.db.exec("rollback");
  expect(await db.admin("select label from avatars where id = 'fox'")).toEqual([{ label: "Mine" }]);
});

it("lets only the host upload files", async () => {
  const add = (u: TestUser) => t.as(u, "insert into storage.objects (bucket_id, name, owner_id) values ('quiz-media', 'x', $1)", [u.id]);
  expect(await errorOf(add(host))).toBe("no error");
  for (const u of [stranger, player]) expect(await errorOf(add(u))).toMatch(/row-level security/);
  expect(await t.as(player, "select * from storage.objects")).toHaveLength(0);
});
