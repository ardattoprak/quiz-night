import { expect, it } from "vitest";
import { isSecretKey, NOTHING_YET, projectRef, readSetup, setupSteps } from "@/core/setup";

const answer = (status: number, body: unknown) => new Response(JSON.stringify(body), { status });

/** A stand-in for Supabase. */
const supabase = (o: { anonymous?: boolean; closed?: boolean; auth?: number; rpc?: () => Response }) =>
  (async (url: string | URL | Request) =>
    String(url).includes("/auth/v1/settings")
      ? answer(o.auth ?? 200, { external: { anonymous_users: o.anonymous ?? false }, disable_signup: o.closed ?? false })
      : (o.rpc?.() ?? answer(404, { code: "PGRST202" }))) as typeof fetch;

it("starts with the keys and leaves the rest for later", async () => {
  expect(setupSteps(await readSetup("", ""))).toEqual({ keys: "todo", database: "waiting", anonymous: "waiting", host: "waiting" });
});

it("tells a wrong key and a sleeping project apart", async () => {
  expect(await readSetup("https://a.supabase.co", "k", supabase({ auth: 401 }))).toEqual({ ...NOTHING_YET, configured: true, reached: true });
  const asleep = (async () => {
    throw new TypeError("Failed to fetch");
  }) as typeof fetch;
  expect(await readSetup("https://a.supabase.co", "k", asleep)).toEqual({ ...NOTHING_YET, configured: true });
});

it("sees an empty project, then a finished one", async () => {
  expect(setupSteps(await readSetup("https://a.supabase.co/", "k", supabase({})))).toEqual({ keys: "ok", database: "todo", anonymous: "todo", host: "waiting" });
  expect((await readSetup("https://a.supabase.co", "k", supabase({ anonymous: true, closed: true }))).anonymous).toBe(false);
  const ready = supabase({ anonymous: true, rpc: () => answer(200, { installed: true, host: true }) });
  expect(setupSteps(await readSetup("https://a.supabase.co", "k", ready))).toEqual({ keys: "ok", database: "ok", anonymous: "ok", host: "ok" });
});

it("knows the project from its address", () => {
  expect(projectRef("https://abcd1234.supabase.co")).toBe("abcd1234");
  expect(projectRef("http://localhost:54321")).toBeNull();
});

it("spots a secret key", () => {
  const jwt = (role: string) => `x.${btoa(JSON.stringify({ role }))}.y`;
  expect(isSecretKey("sb_secret_abc")).toBe(true);
  expect(isSecretKey(jwt("service_role"))).toBe(true);
  expect(isSecretKey(jwt("anon"))).toBe(false);
  expect(isSecretKey("sb_publishable_abc")).toBe(false);
  expect(isSecretKey("")).toBe(false);
});
