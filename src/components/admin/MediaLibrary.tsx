"use client";

import { useRef, useState } from "react";
import type { SupabaseClient } from "@supabase/supabase-js";
import { errorMessage } from "@/core/errors";
import { reloadLibrary, useLibrary, type AvatarItem, type StickerItem, type StickerKind } from "@/lib/library";
import { Button, DottedTitle, Notice } from "@/components/ui";
import { useAdmin } from "./AdminGate";
import { ImageCropper, resizeImage } from "@/components/ImageCropper";
import { slug } from "./quiz-data";
import { useSay } from "@/lib/lang";

const MIN_AVATARS = 12;

const KINDS: { value: StickerKind; label: string }[] = [
  { value: "correct", label: "On a correct answer" },
  { value: "wrong", label: "On a wrong answer" },
  { value: "any", label: "On both" },
];

async function uploadBlob(client: SupabaseClient, folder: string, blob: Blob) {
  const ext = blob.type === "image/png" ? "png" : "jpg";
  const path = `library/${folder}/${crypto.randomUUID()}.${ext}`;
  const { error } = await client.storage.from("quiz-media").upload(path, blob, { contentType: blob.type, cacheControl: "31536000" });
  if (error) throw error;
  return { storage_path: path, image_url: client.storage.from("quiz-media").getPublicUrl(path).data.publicUrl };
}

/** Removes an uploaded file; images the app ships with have no storage path. */
async function removeFile(client: SupabaseClient, path: string | null) {
  if (path) await client.storage.from("quiz-media").remove([path]);
}

type Cropping = { file: File; replace: AvatarItem | null };

export function MediaLibrary() {
  const say = useSay();
  const { client } = useAdmin();
  const lib = useLibrary(client);
  const [tab, setTab] = useState<"avatars" | "stickers">("avatars");
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [cropping, setCropping] = useState<Cropping | null>(null);
  const [newLabel, setNewLabel] = useState("");
  const avatarInput = useRef<HTMLInputElement>(null);
  const stickerInput = useRef<HTMLInputElement>(null);
  const replaceSticker = useRef<StickerItem | null>(null);

  const run = async (fn: () => Promise<unknown>) => {
    setBusy(true);
    setError(null);
    try {
      await fn();
      await reloadLibrary(client);
    } catch (e) {
      setError(errorMessage(e));
    } finally {
      setBusy(false);
    }
  };

  const check = (res: { error: unknown }) => {
    if (res.error) throw res.error;
  };

  // --- avatars -------------------------------------------------------------

  const saveCrop = (blob: Blob) => {
    const job = cropping!;
    setCropping(null);
    run(async () => {
      const file = await uploadBlob(client, "avatars", blob);
      if (job.replace) {
        check(await client.from("avatars").update(file).eq("id", job.replace.id));
        await removeFile(client, job.replace.storage_path);
      } else {
        const label = newLabel.trim() || say("New avatar");
        const id = `${slug(label).slice(0, 24)}-${crypto.randomUUID().slice(0, 4)}`;
        const position = Math.max(0, ...lib.avatars.map((a) => a.position)) + 1;
        check(await client.from("avatars").insert({ id, label, position, ...file }));
      }
      setNewLabel("");
    });
  };

  const removeAvatar = (a: AvatarItem) => {
    const left = lib.avatars.length - 1;
    const warn = left < MIN_AVATARS ? say("Note: {n} avatars will be left, and 12 players need at least 12.", { n: left }) : "";
    if (!confirm([say('Delete the avatar "{name}"?', { name: say(a.label) }), warn].filter(Boolean).join("\n\n"))) return;
    run(async () => {
      check(await client.from("avatars").delete().eq("id", a.id));
      await removeFile(client, a.storage_path);
    });
  };

  // --- stickers ------------------------------------------------------------

  const addOrReplaceSticker = (picked: File) => {
    const replace = replaceSticker.current;
    replaceSticker.current = null;
    run(async () => {
      const file = await uploadBlob(client, "stickers", await resizeImage(picked));
      if (replace) {
        check(await client.from("stickers").update(file).eq("id", replace.id));
        await removeFile(client, replace.storage_path);
      } else {
        const position = Math.max(0, ...lib.stickers.map((s) => s.position)) + 1;
        const label = picked.name.replace(/\.[^.]+$/, "").slice(0, 40);
        check(await client.from("stickers").insert({ kind: "correct", label, position, ...file }));
      }
    });
  };

  const removeSticker = (s: StickerItem) => {
    if (!confirm(say("Delete the sticker \"{name}\"?", { name: say(s.label) }))) return;
    run(async () => {
      check(await client.from("stickers").delete().eq("id", s.id));
      await removeFile(client, s.storage_path);
    });
  };

  // --- shared --------------------------------------------------------------

  const move = <T extends { id: string; position: number }>(table: "avatars" | "stickers", list: T[], i: number, dir: -1 | 1) => {
    const a = list[i];
    const b = list[i + dir];
    if (!b) return;
    // Renumber the whole list so equal positions cannot get stuck.
    const order = list.map((x) => x.id);
    [order[i], order[i + dir]] = [order[i + dir], order[i]];
    run(async () => {
      await Promise.all(order.map((id, position) => client.from(table).update({ position }).eq("id", id)));
    });
    return [a, b];
  };

  const rename = (table: "avatars" | "stickers", id: string, label: string, old: string) => {
    if (label.trim() === old) return;
    run(async () => check(await client.from(table).update({ label: label.trim().slice(0, 40) }).eq("id", id)));
  };

  return (
    <div className="flex flex-col gap-6">
      <div className="flex flex-wrap items-center gap-3">
        <DottedTitle text={say("Pictures")} className="flex-1 text-4xl" />
        <div className="inline-flex rounded-full bg-veil/10 p-1" role="tablist">
          {(
            [
              ["avatars", `${say("Avatars")} (${lib.avatars.length})`],
              ["stickers", `${say("Stickers")} (${lib.stickers.length})`],
            ] as const
          ).map(([key, label]) => (
            <button
              key={key}
              type="button"
              role="tab"
              aria-selected={tab === key}
              onClick={() => setTab(key)}
              className={`rounded-full px-4 py-2 font-bold ${tab === key ? "bg-frame text-ink" : "hover:bg-veil/10"}`}
            >
              {label}
            </button>
          ))}
        </div>
      </div>

      {!lib.loaded && (
        <Notice tone="error">
          {say("The pictures could not be read from the database. Was supabase/setup.sql run in the SQL Editor? The built-in set is shown for now and cannot be changed.")}
        </Notice>
      )}
      {error && <Notice tone="error">{error}</Notice>}

      {tab === "avatars" ? (
        <section className="flex flex-col gap-4">
          <div className="flex flex-wrap items-center gap-3">
            <p className="flex-1 text-sm text-cream/70">
              {say("Players choose one of these when they join; each avatar goes to one player per game.")}
              {lib.avatars.length < MIN_AVATARS && <strong className="text-bad"> {say("For 12 players you need at least 12 avatars.")}</strong>}
            </p>
            <input
              ref={avatarInput}
              type="file"
              accept="image/*"
              className="hidden"
              onChange={(e) => {
                const f = e.target.files?.[0];
                e.target.value = "";
                if (f) setCropping({ file: f, replace: null });
              }}
            />
            <Button onClick={() => avatarInput.current?.click()} disabled={busy || !lib.loaded}>
              {say("+ Add avatar")}
            </Button>
          </div>
          <ul className="grid grid-cols-2 gap-3 sm:grid-cols-4 lg:grid-cols-6">
            {lib.avatars.map((a, i) => (
              <li key={a.id} className="panel flex flex-col items-center gap-2 p-3">
                {/* eslint-disable-next-line @next/next/no-img-element */}
                <img src={a.image_url} alt="" className="h-24 w-24 rounded-full border-4 border-frame bg-white object-cover" />
                <input
                  className="field py-1 text-center text-sm"
                  key={say(a.label)}
                  defaultValue={say(a.label)}
                  maxLength={40}
                  aria-label={say("Avatar name")}
                  disabled={!lib.loaded}
                  onBlur={(e) => rename("avatars", a.id, e.target.value, say(a.label))}
                />
                <div className="flex gap-1">
                  <IconButton label={say("Move left")} onClick={() => move("avatars", lib.avatars, i, -1)} disabled={busy || i === 0 || !lib.loaded}>
                    ←
                  </IconButton>
                  <IconButton label={say("Move right")} onClick={() => move("avatars", lib.avatars, i, 1)} disabled={busy || i === lib.avatars.length - 1 || !lib.loaded}>
                    →
                  </IconButton>
                  <ReplaceButton
                    disabled={busy || !lib.loaded}
                    accept="image/*"
                    onPick={(f) => setCropping({ file: f, replace: a })}
                  />
                  <IconButton label={say("Delete")} onClick={() => removeAvatar(a)} disabled={busy || !lib.loaded}>
                    🗑
                  </IconButton>
                </div>
              </li>
            ))}
          </ul>
        </section>
      ) : (
        <section className="flex flex-col gap-4">
          <div className="flex flex-wrap items-center gap-3">
            <p className="flex-1 text-sm text-cream/70">
              {say("Stickers at the top right of the result card when the answer is shown. Each question gets one from the list.")}
            </p>
            <input
              ref={stickerInput}
              type="file"
              accept="image/*"
              className="hidden"
              onChange={(e) => {
                const f = e.target.files?.[0];
                e.target.value = "";
                if (f) addOrReplaceSticker(f);
              }}
            />
            <Button onClick={() => stickerInput.current?.click()} disabled={busy || !lib.loaded}>
              {say("+ Add sticker")}
            </Button>
          </div>
          <ul className="grid grid-cols-2 gap-3 sm:grid-cols-3 lg:grid-cols-5">
            {lib.stickers.map((s, i) => (
              <li key={s.id} className="panel flex flex-col items-center gap-2 p-3">
                {/* eslint-disable-next-line @next/next/no-img-element */}
                <img src={s.image_url} alt="" className="h-28 w-28 rotate-6 rounded-2xl border-4 border-white bg-white object-contain shadow-lg" />
                <input
                  className="field py-1 text-center text-sm"
                  key={say(s.label)}
                  defaultValue={say(s.label)}
                  maxLength={40}
                  aria-label={say("Sticker name")}
                  disabled={!lib.loaded}
                  onBlur={(e) => rename("stickers", s.id, e.target.value, say(s.label))}
                />
                <select
                  className="field py-1 text-sm"
                  value={s.kind}
                  disabled={busy || !lib.loaded}
                  aria-label={say("When to show it")}
                  onChange={(e) => run(async () => check(await client.from("stickers").update({ kind: e.target.value }).eq("id", s.id)))}
                >
                  {KINDS.map((k) => (
                    <option key={k.value} value={k.value} className="bg-door-900">
                      {say(k.label)}
                    </option>
                  ))}
                </select>
                <div className="flex gap-1">
                  <IconButton label={say("Move left")} onClick={() => move("stickers", lib.stickers, i, -1)} disabled={busy || i === 0 || !lib.loaded}>
                    ←
                  </IconButton>
                  <IconButton label={say("Move right")} onClick={() => move("stickers", lib.stickers, i, 1)} disabled={busy || i === lib.stickers.length - 1 || !lib.loaded}>
                    →
                  </IconButton>
                  <ReplaceButton
                    disabled={busy || !lib.loaded}
                    accept="image/*"
                    onPick={(f) => {
                      replaceSticker.current = s;
                      addOrReplaceSticker(f);
                    }}
                  />
                  <IconButton label={say("Delete")} onClick={() => removeSticker(s)} disabled={busy || !lib.loaded}>
                    🗑
                  </IconButton>
                </div>
              </li>
            ))}
          </ul>
        </section>
      )}

      {cropping && (
        <div className="fixed inset-0 z-50 grid place-items-center bg-black/60 p-4" role="dialog" aria-modal aria-label={say("Crop the avatar")}>
          <div className="frame flex w-full max-w-sm flex-col gap-4 bg-door-800 p-5">
            <h2 className="font-display text-2xl font-bold uppercase">{cropping.replace ? say("{name} · change the picture", { name: say(cropping.replace.label) }) : say("New avatar")}</h2>
            {!cropping.replace && (
              <input className="field" placeholder={say("Name (e.g. Otter)")} maxLength={40} value={newLabel} onChange={(e) => setNewLabel(e.target.value)} autoFocus />
            )}
            <ImageCropper file={cropping.file} onCancel={() => setCropping(null)} onDone={saveCrop} />
          </div>
        </div>
      )}
    </div>
  );
}

function IconButton({ label, onClick, disabled, children }: { label: string; onClick: () => void; disabled?: boolean; children: React.ReactNode }) {
  return (
    <button
      type="button"
      onClick={onClick}
      disabled={disabled}
      aria-label={label}
      title={label}
      className="rounded-lg bg-veil/10 px-2 py-1 text-sm hover:bg-veil/20 disabled:opacity-30"
    >
      {children}
    </button>
  );
}

function ReplaceButton({ onPick, disabled, accept }: { onPick: (f: File) => void; disabled?: boolean; accept: string }) {
  const say = useSay();
  return (
    <label
      className={`cursor-pointer rounded-lg bg-veil/10 px-2 py-1 text-sm hover:bg-veil/20 ${disabled ? "pointer-events-none opacity-30" : ""}`}
      title={say("Change the picture")}
    >
      ✏️
      <input
        type="file"
        accept={accept}
        className="hidden"
        disabled={disabled}
        aria-label={say("Change the picture")}
        onChange={(e) => {
          const f = e.target.files?.[0];
          e.target.value = "";
          if (f) onPick(f);
        }}
      />
    </label>
  );
}
