"use client";

import { useCallback, useEffect, useState } from "react";
import type { SupabaseClient } from "@supabase/supabase-js";
import { errorMessage } from "@/core/errors";
import { FEEDBACK_KINDS, type FeedbackKind } from "@/components/FeedbackButton";
import { Button, DottedTitle, Notice, Spinner } from "@/components/ui";
import { useAdmin } from "./AdminGate";
import { useSay } from "@/lib/lang";
import { locale, translate } from "@/core/i18n";

interface FeedbackItem {
  id: string;
  kind: FeedbackKind;
  message: string;
  nickname: string | null;
  page: string | null;
  user_agent: string | null;
  done: boolean;
  created_at: string;
  games: { title: string; pin: string } | null;
}

type Filter = FeedbackKind | "all" | "open";

async function fetchFeedback(client: SupabaseClient) {
  const { data, error } = await client
    .from("feedback")
    .select("id, kind, message, nickname, page, user_agent, done, created_at, games(title, pin)")
    .order("created_at", { ascending: false })
    .limit(500);
  if (error) throw error;
  return data as unknown as FeedbackItem[];
}

/** "Chrome · macOS"-style summary of a user agent, enough to reproduce a bug. */
function device(ua: string | null) {
  if (!ua) return null;
  const browser = /Edg\//.test(ua) ? "Edge" : /Firefox\//.test(ua) ? "Firefox" : /Chrome\//.test(ua) ? "Chrome" : /Safari\//.test(ua) ? "Safari" : translate("Browser");
  const os = /iPhone|iPad/.test(ua) ? "iOS" : /Android/.test(ua) ? "Android" : /Mac OS X/.test(ua) ? "macOS" : /Windows/.test(ua) ? "Windows" : /Linux/.test(ua) ? "Linux" : "";
  return [browser, os].filter(Boolean).join(" · ");
}

export function FeedbackList() {
  const say = useSay();
  const { client } = useAdmin();
  const [items, setItems] = useState<FeedbackItem[] | null>(null);
  const [filter, setFilter] = useState<Filter>("all");
  const [error, setError] = useState<string | null>(null);

  const load = useCallback(() => {
    setError(null);
    fetchFeedback(client).then(setItems, (e) => {
      setError(errorMessage(e));
      setItems([]);
    });
  }, [client]);

  useEffect(() => {
    let cancelled = false;
    fetchFeedback(client).then(
      (rows) => !cancelled && setItems(rows),
      (e) => {
        if (cancelled) return;
        setError(errorMessage(e));
        setItems([]);
      },
    );
    return () => {
      cancelled = true;
    };
  }, [client]);

  const run = async (fn: () => PromiseLike<{ error: unknown }>) => {
    const { error } = await fn();
    if (error) setError(errorMessage(error));
    load();
  };

  if (!items) return <Spinner label={say("Loading…")} />;

  const shown = items.filter((f) => (filter === "all" ? true : filter === "open" ? !f.done : f.kind === filter));
  const count = (k: Filter) => items.filter((f) => (k === "open" ? !f.done : f.kind === k)).length;
  const tabs: [Filter, string][] = [
    ["all", say("All ({n})", { n: items.length })],
    ["open", say("Open ({n})", { n: count("open") })],
    ...FEEDBACK_KINDS.map((k): [Filter, string] => [k.kind, `${k.icon} ${say(k.label)} (${count(k.kind)})`]),
  ];

  return (
    <div className="flex flex-col gap-6">
      <div className="flex flex-wrap items-center gap-3">
        <DottedTitle text={say("Feedback")} className="flex-1 text-4xl" />
        <Button variant="ghost" size="sm" onClick={load}>
          {say("↻ Refresh")}
        </Button>
      </div>

      <div className="flex flex-wrap gap-1 rounded-2xl bg-veil/10 p-1" role="tablist">
        {tabs.map(([key, label]) => (
          <button
            key={key}
            type="button"
            role="tab"
            aria-selected={filter === key}
            onClick={() => setFilter(key)}
            className={`rounded-full px-4 py-2 text-sm font-bold ${filter === key ? "bg-frame text-ink" : "hover:bg-veil/10"}`}
          >
            {label}
          </button>
        ))}
      </div>

      {error && (
        <Notice tone="error">
          {error}
          {/relation|does not exist|schema cache/i.test(error) && ` · ${say("Was supabase/setup.sql run in the SQL Editor?")}`}
        </Notice>
      )}

      {shown.length === 0 ? (
        <p className="panel p-8 text-center text-cream/70">
          {items.length === 0 ? say("No feedback yet. Players can write from the 💬 tab at the right edge.") : say("Nothing in this filter.")}
        </p>
      ) : (
        <ul className="flex flex-col gap-3">
          {shown.map((f) => {
            const k = FEEDBACK_KINDS.find((x) => x.kind === f.kind);
            return (
              <li key={f.id} className={`panel flex gap-4 p-4 transition ${f.done ? "opacity-55" : ""}`}>
                <span className="text-3xl" title={k && say(k.label)} aria-label={k && say(k.label)}>
                  {k?.icon}
                </span>
                <div className="flex min-w-0 flex-1 flex-col gap-1.5">
                  <p className={`text-lg break-words whitespace-pre-wrap ${f.done ? "line-through decoration-veil/40" : ""}`}>{f.message}</p>
                  <p className="flex flex-wrap gap-x-3 gap-y-1 text-sm text-cream/60">
                    <span className="font-bold text-cream/80">{f.nickname || say("No name")}</span>
                    <span>{new Date(f.created_at).toLocaleString(locale(), { dateStyle: "medium", timeStyle: "short" })}</span>
                    {f.games && (
                      <span>
                        🎮 {f.games.title} · {f.games.pin}
                      </span>
                    )}
                    {f.page && <span>📄 {f.page === "/" ? say("Home page") : f.page}</span>}
                    {device(f.user_agent) && <span title={f.user_agent ?? ""}>💻 {device(f.user_agent)}</span>}
                  </p>
                </div>
                <div className="flex shrink-0 flex-col gap-2">
                  <Button
                    size="sm"
                    variant={f.done ? "ghost" : "success"}
                    onClick={() => run(() => client.from("feedback").update({ done: !f.done }).eq("id", f.id))}
                  >
                    {f.done ? say("↺ Reopen") : say("✓ Done")}
                  </Button>
                  <Button
                    size="sm"
                    variant="ghost"
                    onClick={() => confirm(say("Delete this feedback?")) && run(() => client.from("feedback").delete().eq("id", f.id))}
                  >
                    {say("🗑 Delete")}
                  </Button>
                </div>
              </li>
            );
          })}
        </ul>
      )}
    </div>
  );
}
