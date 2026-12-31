"use client";

import Link from "next/link";
import { useRouter } from "next/navigation";
import { useState, type FormEvent } from "react";
import { register, resendVerification, signIn, verifyEmail } from "@/lib/auth-client";

type AuthFormMode = "login" | "register" | "verify";

const fieldClass =
  "mt-2 w-full rounded-xl border border-white/15 bg-black/20 px-4 py-3 text-sm text-white outline-none transition placeholder:text-white/35 focus:border-cyan-300 focus:ring-2 focus:ring-cyan-300/20";

export function AuthForm({ mode }: { mode: AuthFormMode }) {
  const router = useRouter();
  const [name, setName] = useState("");
  const [email, setEmail] = useState("");
  const [password, setPassword] = useState("");
  const [code, setCode] = useState("");
  const [error, setError] = useState("");
  const [message, setMessage] = useState("");
  const [busy, setBusy] = useState(false);

  async function handleSubmit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    setError("");
    setMessage("");
    setBusy(true);

    try {
      if (mode === "login") {
        await signIn(email, password);
        router.push("/dashboard");
      } else if (mode === "register") {
        const result = await register(name, email, password);
        setMessage(result.message);
        router.push("/verify-email");
      } else {
        await verifyEmail(email, code);
        router.push("/dashboard");
      }
    } catch (cause) {
      setError(cause instanceof Error ? cause.message : "Authentication failed");
    } finally {
      setBusy(false);
    }
  }

  async function handleResendCode() {
    setError("");
    setMessage("");
    setBusy(true);
    try {
      const result = await resendVerification(email);
      setMessage(result.message);
    } catch (cause) {
      setError(cause instanceof Error ? cause.message : "Unable to resend the verification code");
    } finally {
      setBusy(false);
    }
  }

  const title = mode === "login" ? "Welcome back" : mode === "register" ? "Create your account" : "Verify your email";
  const subtitle =
    mode === "verify"
      ? "Enter the six-digit code we sent to your email."
      : mode === "register"
        ? "Create an account to get started."
        : "Sign in to continue to your workspace.";

  return (
    <main className="flex min-h-screen items-center justify-center bg-[#080d18] px-5 py-12 text-white">
      <div className="w-full max-w-md">
        <Link href="/" className="mb-9 inline-flex items-center gap-2 text-sm font-semibold tracking-wide text-cyan-200">
          <span className="grid size-8 place-items-center rounded-lg bg-cyan-300/15 text-cyan-200">V</span>
          VIBECODER
        </Link>
        <section className="rounded-3xl border border-white/10 bg-white/[0.06] p-7 shadow-2xl shadow-cyan-950/30 sm:p-9">
          <h1 className="text-2xl font-semibold tracking-tight">{title}</h1>
          <p className="mt-2 text-sm text-white/60">{subtitle}</p>

          <form className="mt-8 space-y-5" onSubmit={handleSubmit}>
            {mode === "register" && (
              <label className="block text-sm font-medium text-white/85">
                Name
                <input
                  className={fieldClass}
                  autoComplete="name"
                  required
                  value={name}
                  onChange={(event) => setName(event.target.value)}
                />
              </label>
            )}
            <label className="block text-sm font-medium text-white/85">
              Email
              <input
                className={fieldClass}
                type="email"
                autoComplete="email"
                required
                value={email}
                onChange={(event) => setEmail(event.target.value)}
              />
            </label>
            {mode !== "verify" && (
              <label className="block text-sm font-medium text-white/85">
                Password
                <input
                  className={fieldClass}
                  type="password"
                  autoComplete={mode === "register" ? "new-password" : "current-password"}
                  minLength={12}
                  required
                  value={password}
                  onChange={(event) => setPassword(event.target.value)}
                />
                {mode === "register" && <span className="mt-2 block text-xs text-white/45">Use at least 12 characters.</span>}
              </label>
            )}
            {mode === "verify" && (
              <label className="block text-sm font-medium text-white/85">
                Verification code
                <input
                  className={fieldClass}
                  inputMode="numeric"
                  autoComplete="one-time-code"
                  pattern="[0-9]{6}"
                  maxLength={6}
                  required
                  value={code}
                  onChange={(event) => setCode(event.target.value.replace(/\D/g, "").slice(0, 6))}
                />
              </label>
            )}

            {error && <p role="alert" className="rounded-xl bg-red-400/10 px-4 py-3 text-sm text-red-200">{error}</p>}
            {message && <p role="status" className="rounded-xl bg-emerald-400/10 px-4 py-3 text-sm text-emerald-200">{message}</p>}

            <button
              className="w-full rounded-xl bg-cyan-300 px-4 py-3 text-sm font-semibold text-slate-950 transition hover:bg-cyan-200 disabled:cursor-not-allowed disabled:opacity-60"
              type="submit"
              disabled={busy}
            >
              {busy ? "Please wait…" : mode === "login" ? "Sign in" : mode === "register" ? "Create account" : "Verify email"}
            </button>
            {mode === "verify" && (
              <button
                className="w-full rounded-xl px-4 py-2 text-sm font-medium text-cyan-200 hover:bg-white/5 disabled:opacity-60"
                type="button"
                disabled={busy || !email}
                onClick={() => void handleResendCode()}
              >
                Resend verification code
              </button>
            )}
          </form>

          <p className="mt-7 text-center text-sm text-white/55">
            {mode === "login" ? (
              <>New here? <Link className="font-medium text-cyan-200 hover:text-cyan-100" href="/register">Create an account</Link></>
            ) : mode === "register" ? (
              <>Already have an account? <Link className="font-medium text-cyan-200 hover:text-cyan-100" href="/login">Sign in</Link></>
            ) : (
              <>Already verified? <Link className="font-medium text-cyan-200 hover:text-cyan-100" href="/login">Sign in</Link></>
            )}
          </p>
          {mode === "register" && (
            <p className="mt-3 text-center text-sm text-white/45">
              Waiting to verify an account?{" "}
              <Link className="font-medium text-cyan-200 hover:text-cyan-100" href="/verify-email">
                Resend a code
              </Link>
            </p>
          )}
        </section>
      </div>
    </main>
  );
}
