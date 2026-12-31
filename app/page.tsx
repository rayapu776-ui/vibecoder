import Link from "next/link";

export default function Home() {
  return (
    <main className="flex min-h-screen flex-col items-center justify-center bg-[#080d18] px-6 text-center text-white">
      <p className="text-sm font-semibold tracking-[0.25em] text-cyan-200">VIBECODER</p>
      <h1 className="mt-5 max-w-2xl text-4xl font-semibold tracking-tight sm:text-6xl">
        Your workspace, securely connected.
      </h1>
      <p className="mt-5 max-w-xl text-white/60">
        Sign in to manage your account and active devices.
      </p>
      <div className="mt-8 flex gap-3">
        <Link className="rounded-xl bg-cyan-300 px-5 py-3 text-sm font-semibold text-slate-950 hover:bg-cyan-200" href="/login">
          Sign in
        </Link>
        <Link className="rounded-xl border border-white/20 px-5 py-3 text-sm font-semibold hover:bg-white/10" href="/register">
          Create account
        </Link>
      </div>
    </main>
  );
}
