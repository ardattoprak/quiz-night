"use client";

import { useEffect, useState } from "react";
import { errorMessage } from "@/core/errors";
import { isConfigured, playerClient } from "@/lib/supabase";
import { Button, Notice } from "@/components/ui";
import { useSay } from "@/lib/lang";

// A tab on the right edge of the player screens that opens a short form.
// Feedback goes to the `feedback` table, which only the admin can read.

export type FeedbackKind = "idea" | "bug" | "love";

export const FEEDBACK_KINDS: { kind: FeedbackKind; label: string; icon: string }[] = [
  { kind: "idea", label: "Idea", icon: "💡" },
  { kind: "bug", label: "Problem", icon: "🐞" },
  { kind: "love", label: "I liked it", icon: "💜" },
];

const openers = new Set<() => void>();

/** Opens the feedback form from anywhere (the end-of-game screen has its own button). */
export function openFeedback() {
  openers.forEach((fn) => fn());
}

export function FeedbackButton({ gameId = null, nickname = null, hidden = false }: { gameId?: string | null; nickname?: string | null; hidden?: boolean }) {
  const say = useSay();
  const [open, setOpen] = useState(false);

  useEffect(() => {
    const fn = () => setOpen(true);
    openers.add(fn);
    return () => {
      openers.delete(fn);
    };
  }, []);

  if (!isConfigured) return null;
  return (
    <>
      {!hidden && (
        <button
          type="button"
          onClick={() => setOpen(true)}
          className="fixed top-1/2 right-0 z-40 flex -translate-y-1/2 items-center max-sm:top-auto max-sm:bottom-5 max-sm:translate-y-0 gap-1.5 rounded-l-xl bg-door-500 px-1.5 py-3 text-sm font-bold text-white shadow-lg transition hover:pr-2.5 [writing-mode:vertical-rl]"
          aria-label={say("Send feedback")}
        >
          <span>💬</span>
          {/* On a phone the label would cover the page. */}
          <span className="max-sm:hidden">{say("Feedback")}</span>
        </button>
      )}
      {open && <FeedbackDialog gameId={gameId} nickname={nickname} onClose={() => setOpen(false)} />}
    </>
  );
}

function FeedbackDialog({ gameId, nickname, onClose }: { gameId: string | null; nickname: string | null; onClose: () => void }) {
  const say = useSay();
  const [kind, setKind] = useState<FeedbackKind>("idea");
  const [message, setMessage] = useState("");
  const [name, setName] = useState(nickname ?? "");
  const [state, setState] = useState<"idle" | "sending" | "sent">("idle");
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    const onKey = (e: KeyboardEvent) => e.key === "Escape" && onClose();
    document.addEventListener("keydown", onKey);
    return () => document.removeEventListener("keydown", onKey);
  }, [onClose]);

  const send = async () => {
    setState("sending");
    setError(null);
    try {
      const client = playerClient();
      // The home page has no session yet; feedback needs one, like joining does.
      const { data } = await client.auth.getSession();
      if (!data.session) {
        const res = await client.auth.signInAnonymously();
        if (res.error) throw res.error;
      }
      const { error } = await client.from("feedback").insert({
        kind,
        message: message.trim(),
        nickname: name.trim() || null,
        game_id: gameId,
        page: location.pathname.slice(0, 200),
        user_agent: navigator.userAgent.slice(0, 400),
      });
      if (error) throw error;
      setState("sent");
    } catch (e) {
      setError(errorMessage(e));
      setState("idle");
    }
  };

  return (
    <div
      className="fixed inset-0 z-50 grid place-items-center bg-black/60 p-4"
      role="dialog"
      aria-modal
      aria-label={say("Feedback")}
      onPointerDown={(e) => e.target === e.currentTarget && onClose()}
    >
      <div className="frame flex w-full max-w-md animate-pop flex-col gap-4 bg-door-800 p-5">
        {state === "sent" ? (
          <div className="flex flex-col items-center gap-3 py-4 text-center">
            <p className="text-5xl">💜</p>
            <h2 className="font-display text-3xl font-bold uppercase">{say("Thank you!")}</h2>
            <p className="text-cream/75">{say("The host has your message.")}</p>
            <Button onClick={onClose}>{say("Close")}</Button>
          </div>
        ) : (
          <form
            className="flex flex-col gap-4"
            onSubmit={(e) => {
              e.preventDefault();
              if (message.trim()) send();
            }}
          >
            <div className="flex items-start justify-between gap-3">
              <div>
                <h2 className="font-display text-2xl font-bold uppercase">{say("💬 Feedback")}</h2>
                <p className="text-sm text-cream/70">{say("What went well, what broke, what is missing? The host reads everything.")}</p>
              </div>
              <button type="button" onClick={onClose} className="rounded-full px-2 text-xl text-cream/60 hover:text-cream" aria-label={say("Close")}>
                ✕
              </button>
            </div>
            <div className="flex gap-2" role="radiogroup" aria-label={say("Type")}>
              {FEEDBACK_KINDS.map((k) => (
                <button
                  key={k.kind}
                  type="button"
                  role="radio"
                  aria-checked={kind === k.kind}
                  onClick={() => setKind(k.kind)}
                  className={`flex-1 rounded-xl border-2 px-2 py-2 text-sm font-bold transition ${
                    kind === k.kind ? "border-frame bg-frame text-ink" : "border-veil/15 bg-veil/5 hover:bg-veil/10"
                  }`}
                >
                  {k.icon} {say(k.label)}
                </button>
              ))}
            </div>
            <textarea
              className="field min-h-32 resize-y"
              placeholder={kind === "bug" ? say("What happened? Which screen were you on?") : kind === "love" ? say("What did you like most?") : say("What is your idea?")}
              maxLength={2000}
              value={message}
              onChange={(e) => setMessage(e.target.value)}
              autoFocus
              required
            />
            <input className="field" placeholder={say("Your name (optional)")} maxLength={40} value={name} onChange={(e) => setName(e.target.value)} />
            {error && <Notice tone="error">{error}</Notice>}
            <Button type="submit" disabled={!message.trim() || state === "sending"}>
              {state === "sending" ? say("Sending…") : say("Send")}
            </Button>
          </form>
        )}
      </div>
    </div>
  );
}
