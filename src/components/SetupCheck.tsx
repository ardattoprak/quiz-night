"use client";

import { useCallback, useEffect, useState, type ReactNode } from "react";
import Link from "next/link";
import { isSecretKey, projectRef, readSetup, setupSteps, type SetupFacts, type SetupStep, type StepState } from "@/core/setup";
import { supabaseKey, supabaseUrl } from "@/lib/supabase";
import { useSay } from "@/lib/lang";
import { Button, CornerTools, DottedTitle, Notice, Spinner } from "@/components/ui";

const MARK: Record<StepState, { icon: string; className: string }> = {
  ok: { icon: "✓", className: "bg-ok text-white" },
  todo: { icon: "!", className: "bg-frame text-ink" },
  waiting: { icon: "·", className: "bg-veil/15 text-cream/60" },
};

/** Goes through the four things a new copy needs, and says what to do about each. */
export function SetupCheck() {
  const say = useSay();
  const [facts, setFacts] = useState<SetupFacts | null>(null);
  const [busy, setBusy] = useState(false);
  const ref = projectRef(supabaseUrl);
  const dashboard = (path: string) => `https://supabase.com/dashboard/project/${ref ?? "_"}/${path}`;

  useEffect(() => {
    let gone = false;
    readSetup(supabaseUrl, supabaseKey).then((f) => !gone && setFacts(f));
    return () => {
      gone = true;
    };
  }, []);

  const again = useCallback(async () => {
    setBusy(true);
    setFacts(await readSetup(supabaseUrl, supabaseKey));
    setBusy(false);
  }, []);

  const steps = facts && setupSteps(facts);
  const done = steps && Object.values(steps).every((s) => s === "ok");
  const keysHint = !facts?.configured
    ? say("Add NEXT_PUBLIC_SUPABASE_URL and NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY: on Vercel under Settings > Environment Variables, then redeploy; on your computer in .env.local, then restart.")
    : !facts.reached
      ? say("Supabase did not answer. Check the address, and open the project in the dashboard: a free project falls asleep after a quiet week.")
      : say("Supabase refused the key. Copy the publishable key again.");

  return (
    <main className="mx-auto flex w-full max-w-xl flex-1 flex-col justify-center gap-6 p-6 py-16">
      <CornerTools />
      <header className="text-center">
        <DottedTitle text={say("Setup")} className="text-[min(3rem,10vw)]" />
        <p className="mt-2 text-cream/70">{say("Four things, checked live. Nothing here changes your project.")}</p>
      </header>

      {isSecretKey(supabaseKey) && (
        <Notice tone="error">
          {say("Stop: this app was given a secret key. Every visitor can read it. Replace it with the publishable key, and delete the secret key in Supabase.")}
        </Notice>
      )}

      {!steps ? (
        <Spinner label={say("Checking…")} />
      ) : (
        <>
          <ol className="flex flex-col gap-3">
            <Step n="keys" steps={steps} title={say("Connected to Supabase")} hint={keysHint} link={facts?.configured ? dashboard("settings/api-keys") : undefined} />
            <Step
              n="database"
              steps={steps}
              title={say("Database installed")}
              hint={say("Paste the whole of supabase/setup.sql into the SQL Editor and press Run.")}
              link={dashboard("sql/new")}
            />
            <Step
              n="anonymous"
              steps={steps}
              title={say("Players can join without an account")}
              hint={say("Turn on “Allow anonymous sign-ins” and save. Leave “Allow new users to sign up” on as well.")}
              link={dashboard("auth/providers")}
            />
            <Step
              n="host"
              steps={steps}
              title={say("There is a host account")}
              hint={
                <>
                  {say("Add a user with an e-mail and a password, then run this in the SQL Editor:")}
                  <code className="mt-1 block rounded-lg bg-veil/10 px-2 py-1 text-xs break-all">select private.add_host(&apos;you@example.com&apos;);</code>
                </>
              }
              link={dashboard("auth/users")}
            />
          </ol>
          {done && <Notice tone="success">{say("Everything is ready. Have a good game night!")}</Notice>}
          <div className="flex flex-wrap justify-center gap-3">
            {done && (
              <Link href="/admin/login">
                <Button size="lg">{say("Sign in as host")}</Button>
              </Link>
            )}
            <Button size={done ? "lg" : "md"} variant={done ? "ghost" : "primary"} onClick={again} disabled={busy}>
              {busy ? say("Checking…") : say("Check again")}
            </Button>
          </div>
        </>
      )}
    </main>
  );
}

function Step({ n, steps, title, hint, link }: { n: SetupStep; steps: Record<SetupStep, StepState>; title: string; hint: ReactNode; link?: string }) {
  const say = useSay();
  const state = steps[n];
  const word = state === "ok" ? say("Done") : state === "todo" ? say("To do") : say("Comes later");
  return (
    <li className={`panel flex gap-4 p-4 ${state === "waiting" ? "opacity-60" : ""}`}>
      <span className={`grid h-9 w-9 shrink-0 place-items-center rounded-full font-display text-xl font-bold ${MARK[state].className}`} role="img" aria-label={word}>
        {MARK[state].icon}
      </span>
      <div className="min-w-0 flex-1">
        <h2 className="text-lg leading-9 font-bold">{title}</h2>
        {state === "todo" && (
          <div className="flex flex-col items-start gap-2 text-sm text-cream/80">
            <div className="wrap-anywhere">{hint}</div>
            {link && (
              <a href={link} target="_blank" rel="noreferrer" className="font-bold text-accent underline">
                {say("Open in Supabase ↗")}
              </a>
            )}
          </div>
        )}
      </div>
    </li>
  );
}
