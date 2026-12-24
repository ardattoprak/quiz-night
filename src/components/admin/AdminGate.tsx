"use client";

import { createContext, useContext, useEffect, useMemo, useState, type ReactNode } from "react";
import Link from "next/link";
import type { SupabaseClient, User } from "@supabase/supabase-js";
import { adminClient, isConfigured } from "@/lib/supabase";
import { reloadLibrary } from "@/lib/library";
import { ConfigMissing, DottedTitle, LangToggle, Spinner, ThemeToggle } from "@/components/ui";
import { useSay } from "@/lib/lang";

const AdminContext = createContext<{ client: SupabaseClient; user: User } | null>(null);

export function useAdmin() {
  const ctx = useContext(AdminContext);
  if (!ctx) throw new Error("useAdmin must be used inside <AdminGate>");
  return ctx;
}

/** Renders its children only for a signed-in, non-anonymous user. */
export function AdminGate({ children, wide = false }: { children: ReactNode; wide?: boolean }) {
  if (!isConfigured) return <ConfigMissing />;
  return <Gate wide={wide}>{children}</Gate>;
}

// Signing in and out reloads the page instead of using the router: Next.js
// keeps visited pages alive in the background (Activity), and a kept page
// would come back with the session it had before.
let leaving = false;

function toLogin() {
  if (!leaving) window.location.replace("/admin/login");
}

/** Leaving the panel signs out, so coming back asks for the password. */
async function signOutTo(client: SupabaseClient, path: string) {
  leaving = true;
  await client.auth.signOut({ scope: "local" });
  window.location.replace(path);
}

function Gate({ children, wide }: { children: ReactNode; wide: boolean }) {
  const say = useSay();
  const client = useMemo(() => adminClient(), []);
  const [user, setUser] = useState<User | null>(null);

  useEffect(() => {
    const apply = (u: User | undefined) => {
      if (u && !u.is_anonymous) {
        setUser(u);
        reloadLibrary(client);
      } else toLogin();
    };
    client.auth.getSession().then(({ data }) => apply(data.session?.user));
    const { data } = client.auth.onAuthStateChange((event, session) => {
      if (event === "SIGNED_OUT") toLogin();
      else if (session) apply(session.user);
    });
    return () => data.subscription.unsubscribe();
  }, [client]);

  if (!user) {
    return (
      <div className="grid flex-1 place-items-center">
        <Spinner />
      </div>
    );
  }

  return (
    <AdminContext.Provider value={{ client, user }}>
      <header className="host-page flex flex-wrap items-center gap-x-4 gap-y-2 border-b border-veil/10 bg-door-950/60 px-4 py-3">
        <Link href="/admin">
          <DottedTitle text="Quiz Night" lang="en" className="text-2xl" />
        </Link>
        <span className="rounded bg-veil/10 px-2 py-0.5 text-xs tracking-wider text-cream/70 uppercase">{say("Host")}</span>
        <nav className="order-last flex w-full gap-1 overflow-x-auto text-sm font-bold whitespace-nowrap lg:order-none lg:w-auto">
          <Link href="/admin" className="rounded-full px-3 py-1.5 hover:bg-veil/10">
            {say("📝 Quizzes")}
          </Link>
          <Link href="/admin/library" className="rounded-full px-3 py-1.5 hover:bg-veil/10">
            {say("🖼️ Pictures")}
          </Link>
          <Link href="/admin/feedback" className="rounded-full px-3 py-1.5 hover:bg-veil/10">
            {say("💬 Feedback")}
          </Link>
        </nav>
        <span className="flex-1" />
        <button type="button" onClick={() => signOutTo(client, "/")} className="text-sm text-cream/60 underline hover:text-cream">
          {say("Player page")}
        </button>
        <span className="hidden text-sm text-cream/60 sm:inline">{user.email}</span>
        <LangToggle />
        <ThemeToggle />
        <button
          type="button"
          className="text-sm text-cream/60 underline hover:text-cream"
          onClick={() => signOutTo(client, "/admin/login")}
        >
          {say("Sign out")}
        </button>
      </header>
      <main className={`mx-auto flex w-full flex-1 flex-col p-4 sm:p-6 ${wide ? "max-w-[1600px]" : "max-w-6xl"}`}>{children}</main>
    </AdminContext.Provider>
  );
}
