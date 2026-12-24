// What a new copy of the app still needs, for the /setup page.

export type SetupStep = "keys" | "database" | "anonymous" | "host";
export type StepState = "ok" | "todo" | "waiting";

export interface SetupFacts {
  /** The two environment variables are there. */
  configured: boolean;
  /** Supabase answered at all; false for a wrong address or a sleeping project. */
  reached: boolean;
  /** The key was accepted. */
  keyAccepted: boolean;
  /** supabase/setup.sql has been run. */
  installed: boolean;
  anonymous: boolean;
  host: boolean;
}

export const NOTHING_YET: SetupFacts = { configured: false, reached: false, keyAccepted: false, installed: false, anonymous: false, host: false };

/** Steps in the order they are done; the ones that cannot be checked yet are "waiting". */
export function setupSteps(f: SetupFacts): Record<SetupStep, StepState> {
  const connected = f.configured && f.reached && f.keyAccepted;
  const check = (known: boolean, ok: boolean): StepState => (!known ? "waiting" : ok ? "ok" : "todo");
  return {
    keys: connected ? "ok" : "todo",
    database: check(connected, f.installed),
    anonymous: check(connected, f.anonymous),
    host: check(connected && f.installed, f.host),
  };
}

/** "https://abcd.supabase.co" -> "abcd", for links into the dashboard. */
export function projectRef(url: string): string | null {
  return /^https:\/\/([a-z0-9]+)\.supabase\.co\/?$/.exec(url.trim())?.[1] ?? null;
}

/** A secret key would give every visitor full access: it must never be in the app. */
export function isSecretKey(key: string): boolean {
  if (key.startsWith("sb_secret_")) return true;
  try {
    return JSON.parse(atob(key.split(".")[1])).role === "service_role";
  } catch {
    return false;
  }
}

/** Asks Supabase. Reads only: no account is created and nothing changes. */
export async function readSetup(url: string, key: string, fetcher: typeof fetch = fetch): Promise<SetupFacts> {
  const facts = { ...NOTHING_YET, configured: Boolean(url && key) };
  if (!facts.configured) return facts;
  const base = url.replace(/\/+$/, "");
  const headers = { apikey: key, "Content-Type": "application/json" };
  try {
    const auth = await fetcher(`${base}/auth/v1/settings`, { headers });
    facts.reached = true;
    if (!auth.ok) return facts;
    facts.keyAccepted = true;
    const settings = await auth.json();
    // With sign-ups switched off altogether, players cannot get in either.
    facts.anonymous = Boolean(settings.external?.anonymous_users) && !settings.disable_signup;
    const status = await fetcher(`${base}/rest/v1/rpc/setup_status`, { method: "POST", headers, body: "{}" });
    if (status.ok) {
      const s = await status.json();
      facts.installed = Boolean(s.installed);
      facts.host = Boolean(s.host);
    }
  } catch {
    // Unreachable: what is known so far says it.
  }
  return facts;
}
