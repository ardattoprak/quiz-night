"use client";

import { useState } from "react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { Button, CornerTools, DottedTitle } from "@/components/ui";
import { FeedbackButton } from "@/components/FeedbackButton";
import { unlockAudio } from "@/lib/sound";
import { useSay } from "@/lib/lang";

export default function Home() {
  const say = useSay();
  const router = useRouter();
  const [pin, setPin] = useState("");
  const valid = /^\d{6}$/.test(pin);

  return (
    <main className="mx-auto flex w-full max-w-md flex-1 flex-col justify-center gap-8 p-6">
      <CornerTools />
      <FeedbackButton />
      <header className="text-center">
        <p className="font-display text-xl tracking-[0.2em] text-cream/70 uppercase">{say("Live quiz with friends")}</p>
        <DottedTitle text="Quiz Night" lang="en" className="text-6xl sm:text-7xl" />
        <p className="mt-3 text-cream/70">{say("Join with the PIN your host shares")}</p>
      </header>

      <form
        className="frame flex flex-col gap-4 bg-door-800 p-5"
        onSubmit={(e) => {
          e.preventDefault();
          if (!valid) return;
          unlockAudio();
          router.push(`/play/${pin}`);
        }}
      >
        <label className="sr-only" htmlFor="pin">
          {say("Game PIN")}
        </label>
        <input
          id="pin"
          className="field text-center font-display text-4xl tracking-[0.3em]"
          inputMode="numeric"
          autoComplete="off"
          placeholder="PIN"
          maxLength={6}
          value={pin}
          onChange={(e) => setPin(e.target.value.replace(/\D/g, ""))}
          autoFocus
        />
        <Button size="lg" type="submit" disabled={!valid}>
          {say("Enter")}
        </Button>
      </form>

      <Link href="/admin/login" className="text-center text-sm text-cream/50 hover:text-cream">
        {say("Host sign-in →")}
      </Link>
    </main>
  );
}
