"use client";

import { useEffect, useState } from "react";
import Link from "next/link";
import { errorMessage } from "@/core/errors";
import { adminClient, isConfigured } from "@/lib/supabase";
import { Button, ConfigMissing, CornerTools, DottedTitle, Notice } from "@/components/ui";
import { useSay } from "@/lib/lang";

// A full page load into the panel, so no page kept from before the sign-in
// (see AdminGate) comes back with a stale session.
function toPanel() {
  window.location.replace("/admin");
}

export default function AdminLogin() {
  const say = useSay();
  const [email, setEmail] = useState("");
  const [password, setPassword] = useState("");
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);

  // The login page always asks: a session left in this tab ends here.
  useEffect(() => {
    if (isConfigured) adminClient().auth.signOut({ scope: "local" });
  }, []);

  if (!isConfigured) return <ConfigMissing />;

  return (
    <main className="mx-auto flex w-full max-w-sm flex-1 flex-col justify-center gap-6 p-6">
      <CornerTools />
      <header className="text-center">
        <DottedTitle text="Quiz Night" lang="en" className="text-5xl" />
        <p className="mt-1 text-cream/70">{say("Host sign-in")}</p>
      </header>
      <form
        className="frame flex flex-col gap-4 bg-door-800 p-5"
        onSubmit={async (e) => {
          e.preventDefault();
          setBusy(true);
          setError(null);
          const { error } = await adminClient().auth.signInWithPassword({ email, password });
          if (error) {
            setError(error.message === "Invalid login credentials" ? say("Wrong e-mail or password.") : errorMessage(error));
            setBusy(false);
          } else {
            toPanel();
          }
        }}
      >
        <label className="flex flex-col gap-1">
          <span className="text-sm text-cream/70">{say("E-mail")}</span>
          <input className="field" type="email" autoComplete="email" value={email} onChange={(e) => setEmail(e.target.value)} required />
        </label>
        <label className="flex flex-col gap-1">
          <span className="text-sm text-cream/70">{say("Password")}</span>
          <input
            className="field"
            type="password"
            autoComplete="current-password"
            value={password}
            onChange={(e) => setPassword(e.target.value)}
            required
          />
        </label>
        {error && <Notice tone="error">{error}</Notice>}
        <Button type="submit" disabled={busy}>
          {busy ? say("Signing in…") : say("Sign in")}
        </Button>
      </form>
      <Link href="/" className="text-center text-sm text-cream/60 hover:text-cream">
        {say("← Back to the player page")}
      </Link>
    </main>
  );
}
