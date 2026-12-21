import { Suspense } from "react";
import Link from "next/link";
import { redirect } from "next/navigation";
import { CreatePermitSwitcher } from "@/components/CreatePermitSwitcher";
import { getPlantHierarchy } from "@/lib/assets";
import { getSession } from "@/lib/auth";

async function NewPermitLoader() {
  const session = await getSession();
  if (!session) {
    redirect("/login?next=/permits/new");
  }

  const plants = await getPlantHierarchy();
  return <CreatePermitSwitcher plants={plants} />;
}

export default function NewPermitPage() {
  return (
    <div className="min-h-screen bg-slate-50 text-slate-900">
      <header className="border-b border-slate-200 bg-white">
        <div className="mx-auto flex max-w-5xl items-center justify-between px-6 py-4">
          <Link href="/" className="flex items-center gap-3">
            <span className="inline-flex h-8 w-8 items-center justify-center rounded-md bg-amber-600 text-sm font-bold text-white">
              PTW
            </span>
            <div>
              <h1 className="text-base font-semibold tracking-tight text-slate-900">
                Opmaint CMMS
              </h1>
              <p className="text-xs text-slate-500">
                Permit to Work Safety Module
              </p>
            </div>
          </Link>
          <Link
            href="/permits"
            className="rounded-lg border border-slate-300 bg-white px-3.5 py-2 text-xs font-medium text-slate-700 hover:bg-slate-100"
          >
            Back to Permits
          </Link>
        </div>
      </header>

      <main className="mx-auto max-w-5xl px-6 py-10">
        <div className="mb-8">
          <h2 className="text-2xl font-semibold tracking-tight text-slate-900">
            Create Permit Request
          </h2>
          <p className="mt-1.5 text-sm text-slate-600">
            Select the hazard category and complete all mandatory controls.
            Permits are saved as drafts before submission for approval.
          </p>
        </div>

        <Suspense
          fallback={
            <div className="rounded-xl border border-slate-200 bg-white px-6 py-10 text-sm text-slate-500">
              Loading plant equipment hierarchy...
            </div>
          }
        >
          <NewPermitLoader />
        </Suspense>
      </main>
    </div>
  );
}
