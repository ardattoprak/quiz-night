"use client";

import { useEffect, useMemo, useRef, useState } from "react";
import Link from "next/link";
import { useParams } from "next/navigation";
import { errorCode, errorMessage } from "@/core/errors";
import type { GameMode, GamePhase, Player } from "@/core/types";
import type { AvatarItem } from "@/lib/library";
import { isConfigured, playerClient, rpc } from "@/lib/supabase";
import { reloadLibrary, useLibrary } from "@/lib/library";
import { sfx, unlockAudio } from "@/lib/sound";
import { Avatar, Button, ConfigMissing, CornerTools, DottedTitle, Notice, Spinner } from "@/components/ui";
import { FeedbackButton } from "@/components/FeedbackButton";
import { ImageCropper } from "@/components/ImageCropper";
import { PlayerGame } from "./PlayerGame";
import { useSay } from "@/lib/lang";
import { translate } from "@/core/i18n";

interface Peek {
  id: string;
  title: string;
  mode: GameMode;
  phase: GamePhase;
  taken_avatars: string[];
}

type Step = { kind: "loading" } | { kind: "error"; message: string } | { kind: "join" } | { kind: "resume"; me: Player } | { kind: "playing"; me: Player };

export function PlayerApp() {
  const { pin } = useParams<{ pin: string }>();
  if (!isConfigured) return <ConfigMissing />;
  return <PlayerFlow pin={pin} />;
}

function friendly(e: unknown) {
  const msg = errorMessage(e);
  if (/anonymous sign-ins are disabled/i.test(msg)) {
    return translate("Anonymous sign-ins are off in Supabase. The host has to turn them on (see /setup).");
  }
  return msg;
}

function PlayerFlow({ pin }: { pin: string }) {
  const say = useSay();
  const client = useMemo(() => playerClient(), []);
  const [step, setStep] = useState<Step>({ kind: "loading" });
  const [peek, setPeek] = useState<Peek | null>(null);

  useEffect(() => {
    let cancelled = false;
    (async () => {
      try {
        let { data: { session } } = await client.auth.getSession();
        if (!session) {
          const res = await client.auth.signInAnonymously();
          if (res.error) throw res.error;
          session = res.data.session;
        }
        const info = await rpc<Peek | null>(client, "peek_game", { p_pin: pin });
        if (!info) throw new Error("GAME_NOT_FOUND");
        const [{ data: mine }] = await Promise.all([
          client.from("players").select("*").eq("game_id", info.id).eq("user_id", session!.user.id).maybeSingle(),
          // Before the form shows, so it only offers avatars that exist here.
          reloadLibrary(client, pin),
        ]);
        if (cancelled) return;
        setPeek(info);
        if (mine?.is_kicked) throw new Error("KICKED");
        setStep(mine ? { kind: "resume", me: mine as Player } : { kind: "join" });
      } catch (e) {
        if (!cancelled) setStep({ kind: "error", message: friendly(e) });
      }
    })();
    return () => {
      cancelled = true;
    };
  }, [client, pin]);

  if (step.kind === "playing" && peek) {
    return <PlayerGame client={client} gameId={peek.id} me={step.me} />;
  }

  return (
    <main className="mx-auto flex w-full max-w-lg flex-1 flex-col justify-center gap-6 p-4 pt-20 pb-10 sm:pt-10">
      <CornerTools />
      <FeedbackButton gameId={peek?.id} />
      <header className="text-center">
        <Link href="/" className="inline-block">
          <DottedTitle text="Quiz Night" lang="en" className="text-4xl sm:text-5xl" />
        </Link>
        {peek && <p className="mt-2 text-lg text-cream/80">{peek.title}</p>}
      </header>

      {step.kind === "loading" && <Spinner label={say("Looking for the game…")} />}

      {step.kind === "error" && (
        <div className="flex flex-col gap-4">
          <Notice tone="error">{step.message}</Notice>
          <Link href="/" className="text-center text-accent underline">
            {say("Try another PIN")}
          </Link>
        </div>
      )}

      {step.kind === "join" && peek && (
        <JoinForm pin={pin} taken={peek.taken_avatars ?? []} onJoined={(me) => setStep({ kind: "playing", me })} client={client} />
      )}

      {step.kind === "resume" && (
        <div className="frame flex flex-col items-center gap-4 bg-door-800 p-6 text-center">
          <Avatar id={step.me.avatar} size={96} />
          <p className="text-xl">
            {say("Welcome back,")} <strong>{step.me.nickname}</strong>!
          </p>
          <Button
            size="lg"
            onClick={() => {
              unlockAudio();
              setStep({ kind: "playing", me: step.me });
            }}
          >
            {say("Back to the game")}
          </Button>
        </div>
      )}
    </main>
  );
}

function anyFree(avatars: AvatarItem[], taken: string[]): string | null {
  const free = avatars.filter((a) => !taken.includes(a.id));
  return free.length ? free[Math.floor(Math.random() * free.length)].id : null;
}

function JoinForm({
  pin,
  client,
  taken: initiallyTaken,
  onJoined,
}: {
  pin: string;
  client: ReturnType<typeof playerClient>;
  taken: string[];
  onJoined: (p: Player) => void;
}) {
  const say = useSay();
  const { avatars } = useLibrary();
  const [nickname, setNickname] = useState("");
  const [taken, setTaken] = useState(initiallyTaken);
  const [avatar, setAvatar] = useState<string | null>(() => anyFree(avatars, initiallyTaken));
  // Whether the player picked the avatar, or it is still the one they were given.
  const [chosen, setChosen] = useState(false);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [photo, setPhoto] = useState<File | null>(null);
  const photoInput = useRef<HTMLInputElement>(null);

  // A player's own photo becomes an avatar in the shared list, so it is there for later games too.
  const savePhoto = async (blob: Blob) => {
    setPhoto(null);
    setBusy(true);
    setError(null);
    try {
      const image = await new Promise<string>((resolve, reject) => {
        const reader = new FileReader();
        reader.onload = () => resolve(reader.result as string);
        reader.onerror = () => reject(reader.error);
        reader.readAsDataURL(blob);
      });
      const added = await rpc<AvatarItem>(client, "add_photo_avatar", { p_label: nickname.trim() || say("Photo"), p_image: image });
      await reloadLibrary(client, pin);
      setAvatar(added.id);
      setChosen(true);
      sfx.join();
    } catch (err) {
      setError(errorMessage(err));
    } finally {
      setBusy(false);
    }
  };

  const submit = async (e: React.FormEvent) => {
    e.preventDefault();
    unlockAudio();
    setBusy(true);
    setError(null);
    let wish = avatar;
    for (let left = 5; ; left--) {
      try {
        const me = await rpc<Player>(client, "join_game", { p_pin: pin, p_nickname: nickname, p_avatar: wish });
        if (!me?.id) throw new Error("GAME_NOT_FOUND");
        sfx.join();
        onJoined(me);
        return;
      } catch (err) {
        // Someone was quicker: show which avatars are gone now.
        const info = await rpc<Peek | null>(client, "peek_game", { p_pin: pin }).catch(() => null);
        const now = info?.taken_avatars ?? [];
        if (info) setTaken(now);
        if (wish && now.includes(wish)) {
          // An avatar the player did not pick is simply swapped for a free one.
          wish = chosen ? null : anyFree(avatars, now);
          setAvatar(wish);
          if (wish && left > 0 && errorCode(err) === "AVATAR_TAKEN") continue;
        }
        setError(friendly(err));
        setBusy(false);
        return;
      }
    }
  };

  return (
    <>
      <form onSubmit={submit} className="frame flex flex-col gap-5 bg-door-800 p-5 sm:p-6">
        <label className="flex flex-col gap-2">
          <span className="font-display text-lg font-bold tracking-wide uppercase">{say("Your name")}</span>
          <input
            className="field text-xl"
            value={nickname}
            onChange={(e) => setNickname(e.target.value)}
            maxLength={20}
            placeholder={say("E.g. Captain Quiz")}
            autoFocus
            required
          />
        </label>
        <fieldset className="flex flex-col gap-2">
          <legend className="mb-2 font-display text-lg font-bold tracking-wide uppercase">{say("Your avatar")}</legend>
          <div className="grid grid-cols-4 gap-3 sm:grid-cols-5">
            <button
              type="button"
              onClick={() => photoInput.current?.click()}
              disabled={busy}
              className="group flex flex-col items-center gap-1 rounded-2xl p-1 transition hover:-translate-y-1 hover:bg-veil/10"
              title={say("Add your own photo")}
            >
              {/* The same circle as the avatars next to it. */}
              <span className="grid h-14 w-14 place-items-center rounded-full border-2 border-dashed border-veil/40 text-2xl group-hover:border-frame">📷</span>
              <span className="text-[11px] leading-none font-bold whitespace-nowrap text-cream/80">{say("Add photo")}</span>
            </button>
            <input
              ref={photoInput}
              type="file"
              accept="image/*"
              className="hidden"
              onChange={(e) => {
                const f = e.target.files?.[0];
                e.target.value = "";
                if (f) setPhoto(f);
              }}
            />
            {avatars.map((a) => {
              const gone = taken.includes(a.id);
              const mine = a.id === avatar;
              return (
                <button
                  key={a.id}
                  type="button"
                  disabled={gone}
                  onClick={() => {
                    setAvatar(a.id);
                    setChosen(true);
                  }}
                  className={`group flex flex-col items-center gap-1 rounded-2xl p-1 transition ${
                    mine ? "scale-110 bg-frame/90" : gone ? "opacity-25 grayscale" : "hover:-translate-y-1 hover:bg-veil/10"
                  }`}
                  aria-pressed={mine}
                  aria-label={gone ? say("{name} (taken)", { name: say(a.label) }) : say(a.label)}
                  title={gone ? say("{name} · someone else took it", { name: say(a.label) }) : say(a.label)}
                >
                  <Avatar id={a.id} size={56} className={mine ? "border-ink" : ""} />
                </button>
              );
            })}
          </div>
          <p className="text-center text-sm text-cream/60">{avatar ? say(avatars.find((a) => a.id === avatar)?.label ?? "") : say("Choose an avatar")}</p>
        </fieldset>
        {error && <Notice tone="error">{error}</Notice>}
        <Button size="lg" type="submit" disabled={busy || !nickname.trim() || !avatar}>
          {busy ? say("Wait…") : say("Join")}
        </Button>
      </form>
      {photo && (
        <div className="fixed inset-0 z-50 grid place-items-center bg-black/60 p-4" role="dialog" aria-modal aria-label={say("Crop your photo")}>
          <div className="frame flex w-full max-w-sm flex-col gap-4 bg-door-800 p-5">
            <h2 className="font-display text-2xl font-bold uppercase">{say("📷 Your photo")}</h2>
            <p className="-mt-2 text-sm text-cream/70">{say("It joins the avatar list, so you can pick it in later games too.")}</p>
            <ImageCropper file={photo} onCancel={() => setPhoto(null)} onDone={savePhoto} outSize={192} quality={0.82} />
          </div>
        </div>
      )}
    </>
  );
}
