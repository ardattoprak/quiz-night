import { beforeAll, expect, it } from "vitest";
import { TestDb, type TestUser } from "./harness";

let t: TestDb;
let admin: TestUser;
let player: TestUser;

beforeAll(async () => {
  t = await TestDb.create();
  admin = await t.user(false);
  player = await t.user(true);
});

async function errorOf(p: Promise<unknown>) {
  try {
    await p;
  } catch (e) {
    return (e as Error).message;
  }
  return "no error";
}

it("ships 16 avatars and 6 stickers, readable by players", async () => {
  expect(await t.as(player, "select id from avatars")).toHaveLength(16);
  const stickers = await t.as<{ kind: string }>(player, "select kind from stickers");
  expect(stickers).toHaveLength(6);
  expect(new Set(stickers.map((s) => s.kind))).toEqual(new Set(["correct", "wrong", "any"]));
});

it("lets only the admin add, change and remove them", async () => {
  expect(await errorOf(t.as(player, "insert into avatars (id, label, image_url) values ('otter', 'Otter', '/x.jpg')"))).toMatch(/row-level security/);
  expect(await t.as(player, "update avatars set label = 'hacked' where id = 'fox' returning id")).toHaveLength(0);
  expect(await t.as(player, "delete from stickers returning id")).toHaveLength(0);

  await t.as(admin, "insert into avatars (id, label, image_url, position) values ('otter', 'Otter', '/x.jpg', 17)");
  await t.as(admin, "update avatars set label = 'Otter 2' where id = 'otter'");
  const [g] = await t.as<{ label: string }>(player, "select label from avatars where id = 'otter'");
  expect(g.label).toBe("Otter 2");
  expect(await errorOf(t.as(admin, "insert into avatars (id, image_url) values ('Bad Id!', '/x.jpg')"))).toMatch(/check constraint/);
  expect(await errorOf(t.as(admin, "insert into stickers (kind, image_url) values ('maybe', '/x.jpg')"))).toMatch(/check constraint/);
  await t.as(admin, "delete from avatars where id = 'otter'");
  expect(await t.as(player, "select id from avatars")).toHaveLength(16);
});
