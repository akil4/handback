import { Suspense } from "react";
import Link from "next/link";
import { LogoutButton } from "@/components/LogoutButton";
import { formatRoleLabel, getSession } from "@/lib/auth";

async function SessionPanel() {
  const user = await getSession();

  if (!user) {
    return (
      <div className="flex flex-col items-start justify-between gap-4 rounded-lg border border-slate-200 bg-slate-50 p-5 sm:flex-row sm:items-center">
        <div>
          <p className="text-sm font-medium text-slate-900">
            Not signed in
          </p>
          <p className="mt-1 text-xs text-slate-600">
            Sign in with one of the seeded plant roles to access permit
            workflows.
          </p>
        </div>
        <Link
          href="/login"
          className="inline-flex shrink-0 items-center rounded-lg bg-slate-900 px-4 py-2 text-sm font-semibold text-white transition hover:bg-slate-800"
        >
          Sign in
        </Link>
      </div>
    );
  }

  return (
    <div className="flex flex-col items-start justify-between gap-4 rounded-lg border border-emerald-200 bg-emerald-50 p-5 sm:flex-row sm:items-center">
      <div>
        <div className="flex flex-wrap items-center gap-2">
          <p className="text-sm font-semibold text-slate-900">{user.name}</p>
          <span className="rounded-full bg-amber-100 px-2.5 py-0.5 text-xs font-medium text-amber-800">
            {formatRoleLabel(user.role)}
          </span>
        </div>
        <p className="mt-1 font-mono text-xs text-slate-600">{user.email}</p>
      </div>
      <LogoutButton />
    </div>
  );
}

export default function Home() {
  return (
    <div className="min-h-screen bg-slate-50 text-slate-900">
      <header className="border-b border-slate-200 bg-white">
        <div className="mx-auto flex max-w-5xl items-center justify-between px-6 py-4">
          <div className="flex items-center gap-3">
            <span className="inline-flex h-8 w-8 items-center justify-center rounded-md bg-amber-600 text-sm font-bold text-white">
              PTW
            </span>
            <div>
              <h1 className="text-base font-semibold tracking-tight text-slate-900">
                Handback
              </h1>
              <p className="text-xs text-slate-500">
                Permit to Work Safety Module
              </p>
            </div>
          </div>
          <nav className="flex items-center gap-2">
            <Link
              href="/permits"
              className="rounded-md border border-slate-200 px-3 py-1.5 text-xs font-medium text-slate-700 hover:bg-slate-100"
            >
              Permits
            </Link>
            <Link
              href="/login"
              className="rounded-md border border-slate-200 px-3 py-1.5 text-xs font-medium text-slate-700 hover:bg-slate-100"
            >
              Account
            </Link>
          </nav>
        </div>
      </header>

      <main className="mx-auto max-w-5xl px-6 py-16">
        <div className="space-y-6 rounded-xl border border-slate-200 bg-white p-8 shadow-sm">
          <div className="flex flex-col items-start justify-between gap-4 sm:flex-row sm:items-center">
            <div>
              <h2 className="text-2xl font-semibold tracking-tight text-slate-900">
                Permit to Work Workspace
              </h2>
              <p className="mt-3 max-w-2xl text-sm leading-relaxed text-slate-600">
                Manage Hot Work, Confined Space, Working at Height, and LOTO
                permits with role-scoped approvals, SIMOPS conflict checks,
                automatic expiry, and verified area handback.
              </p>
            </div>
            <div className="flex shrink-0 items-center gap-2">
              <Link
                href="/permits"
                className="inline-flex items-center rounded-lg border border-slate-300 bg-white px-4 py-2 text-sm font-medium text-slate-700 transition hover:bg-slate-100"
              >
                Open Dashboard
              </Link>
              <Link
                href="/permits/new"
                className="inline-flex items-center rounded-lg bg-slate-900 px-4 py-2 text-sm font-semibold text-white transition hover:bg-slate-800"
              >
                New Permit
              </Link>
            </div>
          </div>

          <Suspense
            fallback={
              <div className="rounded-lg border border-slate-200 bg-slate-50 p-5 text-sm text-slate-500">
                Checking session...
              </div>
            }
          >
            <SessionPanel />
          </Suspense>
        </div>
      </main>
    </div>
  );
}
