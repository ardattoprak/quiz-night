"use client";

import { useEffect, useSyncExternalStore } from "react";
import type { SupabaseClient } from "@supabase/supabase-js";
import { AVATARS, STICKERS } from "@/core/theme";

// Avatars and verdict stickers, managed from the admin panel. Until the list
// has loaded (or if the tables are missing), the set the app ships with is
// used, so screens never wait on it.

export interface AvatarItem {
  id: string;
  label: string;
  image_url: string;
  storage_path: string | null;
  position: number;
  /** Set for a player's own photo (stored in the row as a data URL). */
  uploaded_by?: string | null;
}

export type StickerKind = "correct" | "wrong" | "any";

export interface StickerItem {
  id: string;
  kind: StickerKind;
  label: string;
  image_url: string;
  storage_path: string | null;
  position: number;
}

interface Library {
  avatars: AvatarItem[];
  stickers: StickerItem[];
  loaded: boolean;
}

const BUILT_IN: Library = {
  avatars: AVATARS.map((a, i) => ({ ...a, image_url: `/avatars/${a.id}.svg`, storage_path: null, position: i })),
  stickers: STICKERS.map((s, i) => ({ ...s, image_url: `/stickers/${s.id}.svg`, storage_path: null, position: i })),
  loaded: false,
};

let library: Library = BUILT_IN;
let loading: Promise<void> | null = null;
let lastClient: SupabaseClient | null = null;
let lastPin: string | undefined;
let lastMissReload = 0;
const listeners = new Set<() => void>();

function set(next: Library) {
  library = next;
  listeners.forEach((fn) => fn());
}

/**
 * Players get the avatars through the PIN of their game: photos other players
 * added are not readable otherwise.
 */
async function readAvatars(client: SupabaseClient, pin?: string) {
  if (!pin) return client.from("avatars").select("*").order("position").order("created_at");
  return client.rpc("list_avatars", { p_pin: pin });
}

/** Reads both lists again (after an admin change, or on first use). */
export async function reloadLibrary(client: SupabaseClient, pin?: string) {
  lastClient = client;
  lastPin = pin;
  const [a, s] = await Promise.all([
    readAvatars(client, pin),
    client.from("stickers").select("*").order("position").order("created_at"),
  ]);
  // Missing tables or no session: keep what the app ships with.
  if (a.error || s.error) return;
  set({ avatars: a.data as AvatarItem[], stickers: s.data as StickerItem[], loaded: true });
}

function subscribe(fn: () => void) {
  listeners.add(fn);
  return () => {
    listeners.delete(fn);
  };
}

const get = () => library;
const getServer = () => BUILT_IN;

/** The current library; pass a signed-in client to load it once. */
export function useLibrary(client?: SupabaseClient | null): Library {
  useEffect(() => {
    if (!client || library.loaded || loading) return;
    loading = reloadLibrary(client).finally(() => {
      loading = null;
    });
  }, [client]);
  return useSyncExternalStore(subscribe, get, getServer);
}

/**
 * An avatar this screen does not know yet: a player has just added their
 * photo. Reads the list again, at most every few seconds.
 */
export function loadMissingAvatar(id: string) {
  if (!lastClient || library.avatars.some((a) => a.id === id)) return;
  if (performance.now() - lastMissReload < 4000) return;
  lastMissReload = performance.now();
  reloadLibrary(lastClient, lastPin);
}

export function avatarUrl(lib: Library, id: string): string | null {
  return lib.avatars.find((a) => a.id === id)?.image_url ?? BUILT_IN.avatars.find((a) => a.id === id)?.image_url ?? null;
}

/** The same sticker on every screen for a given question and verdict. */
export function stickerFor(lib: Library, questionId: string, correct: boolean): StickerItem | null {
  const pool = lib.stickers.filter((s) => s.kind === "any" || s.kind === (correct ? "correct" : "wrong"));
  if (!pool.length) return null;
  let h = 0;
  for (const ch of questionId) h = (h * 31 + ch.charCodeAt(0)) >>> 0;
  return pool[h % pool.length];
}
