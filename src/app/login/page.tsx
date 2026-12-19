import { Suspense } from "react";
import Link from "next/link";
import { LoginForm } from "@/components/LoginForm";

export default function LoginPage() {
  return (
    <div className="flex min-h-screen flex-col items-center justify-center bg-slate-50 px-6 py-12 text-slate-900">
      <div className="w-full max-w-md rounded-xl border border-slate-200 bg-white p-8 shadow-sm">
        <div className="mb-6 flex items-center gap-3">
          <span className="inline-flex h-9 w-9 items-center justify-center rounded-md bg-amber-600 text-sm font-bold text-white">
            PTW
          </span>
          <div>
            <h1 className="text-lg font-semibold tracking-tight text-slate-900">
              Opmaint CMMS
            </h1>
            <p className="text-xs text-slate-500">
              Permit to Work — Sign in to continue
            </p>
          </div>
        </div>

        <Suspense
          fallback={
            <div className="py-8 text-center text-sm text-slate-500">
              Loading sign-in form...
            </div>
          }
        >
          <LoginForm />
        </Suspense>

        <p className="mt-6 text-center text-xs text-slate-500">
          <Link href="/" className="font-medium text-slate-700 hover:underline">
            Back to overview
          </Link>
        </p>
      </div>
    </div>
  );
}
