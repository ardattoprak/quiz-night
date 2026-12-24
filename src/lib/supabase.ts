import { createClient, type SupabaseClient } from "@supabase/supabase-js";

export const supabaseUrl = process.env.NEXT_PUBLIC_SUPABASE_URL ?? "";
export const supabaseKey =
  process.env.NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY ?? process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY ?? "";

export const isConfigured = Boolean(supabaseUrl && supabaseKey);

let admin: SupabaseClient | null = null;
let player: SupabaseClient | null = null;

/**
 * The admin's session lives in sessionStorage: a refresh (in the middle of a
 * game) keeps it, but a new tab or a restarted browser asks for the password
 * again, and so does every visit to the login page.
 */
export function adminClient(): SupabaseClient {
  if (!admin && typeof window !== "undefined") {
    // Sessions from before were kept in localStorage; drop them.
    Object.keys(localStorage)
      .filter((k) => k.startsWith("qn-admin"))
      .forEach((k) => localStorage.removeItem(k));
  }
  admin ??= createClient(supabaseUrl, supabaseKey, {
    auth: {
      storageKey: "qn-admin",
      storage: typeof window === "undefined" ? undefined : window.sessionStorage,
      persistSession: true,
      autoRefreshToken: true,
    },
  });
  return admin;
}

/**
 * A player's anonymous session lives in sessionStorage: a refresh keeps the
 * same player, and every new tab is a new player (handy for testing).
 */
export function playerClient(): SupabaseClient {
  player ??= createClient(supabaseUrl, supabaseKey, {
    auth: {
      storageKey: "qn-player",
      storage: typeof window === "undefined" ? undefined : window.sessionStorage,
      persistSession: true,
      autoRefreshToken: true,
    },
  });
  return player;
}

/** Calls an RPC and throws its error, so callers can use try/catch. */
export async function rpc<T>(client: SupabaseClient, fn: string, args: Record<string, unknown> = {}): Promise<T> {
  const { data, error } = await client.rpc(fn, args);
  if (error) throw error;
  return data as T;
}
