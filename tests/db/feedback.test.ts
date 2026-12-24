import { beforeAll, expect, it } from "vitest";
import { TestDb, type TestUser } from "./harness";

let t: TestDb;
let admin: TestUser;
let player: TestUser;
let other: TestUser;

beforeAll(async () => {
  t = await TestDb.create();
  admin = await t.user(false);
  player = await t.user(true);
  other = await t.user(true);
});

async function errorOf(p: Promise<unknown>) {
  try {
    await p;
  } catch (e) {
    return (e as Error).message;
  }
  return "no error";
}

it("lets a player send feedback that only the admin can read", async () => {
  await t.as(player, "insert into feedback (kind, message, nickname) values ('bug', 'The video froze', 'Ege')");

  // Sending works without reading it back; nobody but the admin sees the rows.
  expect(await t.as(player, "select id from feedback")).toHaveLength(0);
  expect(await t.as(other, "select id from feedback")).toHaveLength(0);
  const rows = await t.as<{ kind: string; message: string; user_id: string; done: boolean }>(admin, "select * from feedback");
  expect(rows).toHaveLength(1);
  expect(rows[0]).toMatchObject({ kind: "bug", message: "The video froze", user_id: player.id, done: false });
});

it("rejects empty, unknown or spoofed feedback", async () => {
  expect(await errorOf(t.as(player, "insert into feedback (message) values ('   ')"))).toMatch(/check constraint/);
  expect(await errorOf(t.as(player, "insert into feedback (kind, message) values ('rant', 'x')"))).toMatch(/check constraint/);
  expect(await errorOf(t.as(player, `insert into feedback (message, user_id) values ('x', '${other.id}')`))).toMatch(/row-level security/);
  expect(await errorOf(t.asAnon("insert into feedback (message) values ('x')"))).toMatch(/permission denied/);
});

it("lets only the admin mark feedback done or delete it", async () => {
  expect(await t.as(player, "update feedback set done = true returning id")).toHaveLength(0);
  expect(await t.as(player, "delete from feedback returning id")).toHaveLength(0);

  expect(await t.as(admin, "update feedback set done = true returning id")).toHaveLength(1);
  expect(await t.as(admin, "delete from feedback returning id")).toHaveLength(1);
});
