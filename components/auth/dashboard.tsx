"use client";

import Link from "next/link";
import { useRouter } from "next/navigation";
import { useEffect, useState } from "react";
import {
  authenticatedRequest,
  clearAccessToken,
  restoreSession,
  signOut,
  signOutAll,
  type AuthSession,
  type AuthUser,
} from "@/lib/auth-client";

type SessionResponse = {
  currentSessionId: string;
  sessions: AuthSession[];
};

export function Dashboard() {
  const router = useRouter();
  const [user, setUser] = useState<AuthUser | null>(null);
  const [sessions, setSessions] = useState<AuthSession[]>([]);
  const [error, setError] = useState("");
  const [loading, setLoading] = useState(true);

  useEffect(() => {
    let active = true;
    void (async () => {
      try {
        const currentUser = await restoreSession();
        if (!active) return;
        if (!currentUser) {
          router.replace("/login");
          return;
        }
        setUser(currentUser);
        const response = await authenticatedRequest<SessionResponse>("/sessions");
        if (active) setSessions(response.sessions);
      } catch (cause) {
        if (active) setError(cause instanceof Error ? cause.message : "Unable to load your sessions");
      } finally {
        if (active) setLoading(false);
      }
    })();
    return () => {
      active = false;
    };
  }, [router]);

  async function handleSignOut() {
    try {
      await signOut();
      router.replace("/login");
    } catch (cause) {
      setError(cause instanceof Error ? cause.message : "Unable to sign out");
    }
  }

  async function handleSignOutAll() {
    try {
      await signOutAll();
      router.replace("/login");
    } catch (cause) {
      setError(cause instanceof Error ? cause.message : "Unable to sign out of all devices");
    }
  }

  async function revokeSession(session: AuthSession) {
    try {
      await authenticatedRequest(`/sessions/${encodeURIComponent(session.id)}`, { method: "DELETE" });
      if (session.current) {
        clearAccessToken();
        router.replace("/login");
      } else {
        setSessions((current) => current.filter((item) => item.id !== session.id));
      }
    } catch (cause) {
      setError(cause instanceof Error ? cause.message : "Unable to revoke this session");
    }
  }

  return (
    <main className="min-h-screen bg-[#080d18] px-5 py-12 text-white">
      <div className="mx-auto max-w-4xl">
        <header className="flex flex-wrap items-center justify-between gap-4">
          <Link href="/" className="font-semibold tracking-wide text-cyan-200">VIBECODER</Link>
          <button className="rounded-xl border border-white/15 px-4 py-2 text-sm hover:bg-white/10" onClick={handleSignOut}>
            Sign out
          </button>
        </header>

        <section className="mt-12 rounded-3xl border border-white/10 bg-white/[0.06] p-7 sm:p-9">
          {loading ? (
            <p className="text-white/60">Loading your account…</p>
          ) : (
            <>
              <p className="text-sm font-medium text-cyan-200">ACCOUNT</p>
              <h1 className="mt-2 text-3xl font-semibold">{user?.name ?? "Your account"}</h1>
              <p className="mt-2 text-white/60">{user?.email}</p>

              <div className="mt-10 flex flex-wrap items-center justify-between gap-4">
                <div>
                  <h2 className="text-xl font-semibold">Active devices</h2>
                  <p className="mt-1 text-sm text-white/55">Review and sign out of individual sessions.</p>
                </div>
                <button
                  className="rounded-xl border border-red-300/30 px-4 py-2 text-sm text-red-200 transition hover:bg-red-300/10"
                  onClick={handleSignOutAll}
                >
                  Sign out everywhere
                </button>
              </div>

              <ul className="mt-5 divide-y divide-white/10">
                {sessions.map((session) => (
                  <li key={session.id} className="flex flex-wrap items-center justify-between gap-4 py-5">
                    <div className="min-w-0">
                      <p className="break-all text-sm font-medium">
                        {session.userAgent ?? "Unknown device"}{session.current ? " · This device" : ""}
                      </p>
                      <p className="mt-1 text-xs text-white/45">
                        Last active {new Date(session.lastUsedAt).toLocaleString()}
                      </p>
                    </div>
                    <button
                      className="rounded-lg px-3 py-2 text-sm text-white/65 hover:bg-white/10 hover:text-white"
                      onClick={() => void revokeSession(session)}
                    >
                      Sign out
                    </button>
                  </li>
                ))}
              </ul>
            </>
          )}
          {error && <p role="alert" className="mt-5 rounded-xl bg-red-400/10 px-4 py-3 text-sm text-red-200">{error}</p>}
        </section>
      </div>
    </main>
  );
}
