# Opmaint CMMS — Permit to Work (PTW) Module

A Permit to Work safety workflow module for industrial plant maintenance operations, built with **Next.js 16 (App Router)**, **React 19**, **TypeScript**, **Tailwind CSS v4**, **Prisma 7**, and **PostgreSQL (Neon)**.

> **Live Demo:** _Add your deployed Vercel URL here after connecting this repo and setting environment variables._

---

## Core Features

- **4 permit types on a shared schema registry (`src/lib/permit-registry.ts`):** `HOT_WORK`, `CONFINED_SPACE`, `WORKING_AT_HEIGHT`, and `LOTO` share one `Permit` table, one multi-step dynamic form (`DynamicPermitForm.tsx`), and one Zod validation pipeline. A 5th type (e.g., `EXCAVATION`) can be added by registering a new definition—no migration or workflow rewrite required.
- **Backend-enforced state machine (`src/lib/state-machine.ts`):**
  - `DRAFT → PENDING_APPROVAL → APPROVED → ACTIVE → SUSPENDED ↔ ACTIVE`
  - `PENDING_APPROVAL → REJECTED`, `APPROVED / ACTIVE / SUSPENDED → EXPIRED`, `ACTIVE → CLOSED → CLOSED_VERIFIED`, non-terminal → `CANCELLED`
  - Requires **two distinct approvers** (`AREA_OWNER` + `SAFETY_OFFICER`) before activation, blocks activation before `plannedStart` or after `plannedEnd`, rejects illegal transitions server-side (`409`), and uses atomic `updateMany` checks against concurrent writes.
- **RBAC & separation of duties (`src/lib/permissions.ts`):**
  - 4 roles: `REQUESTER`, `AREA_OWNER` (scoped to assigned area), `SAFETY_OFFICER`, and `ADMIN`.
  - **No self-approval for anyone** (including `ADMIN`) on approvals, rejections, extension decisions, or Step 2 closure verification—including blocking an `ADMIN` who closed Step 1 from verifying Step 2.
  - Disallowed workflow buttons are hidden in the UI (`PermitActionPanel.tsx`) and enforced independently on every API route.
- **Immutable audit timeline (`src/lib/audit.ts`, `AuditTimeline.tsx`):**
  - Records creation, state transitions, approvals, rejections, work logs, extensions, auto-expiry (`System · Auto-Expiry` with nullable `actor_id`), and **per-field diffs** (`old → new` + mandatory reason) for post-submission edits.
  - Location and planned validity window are locked after submission so area scope and extension caps cannot be bypassed via `PATCH`.
- **Two-step closure & active-only work logs:**
  - `ACTIVE → CLOSED` (requester/`ADMIN` completion notes + optional signature) followed by `CLOSED → CLOSED_VERIFIED` (independent Safety Officer/`ADMIN` area-clean checklist + optional signature).
  - Work logs (`ENTRY`, `EXIT`, `WORK_NOTE`) are rejected (`409`) unless the permit is `ACTIVE` and within its validity window.
- **Real expiry (works with browser closed):**
  - Live browser countdown (`<2h` **Expiring Soon** badge) plus server-side lazy `expireStalePermits()` enforcement on reads and mutations, and an authenticated `/api/cron/expire` sweep (`vercel.json`). `EXPIRED` is terminal and never reactivates.
- **Capped extensions (`src/lib/extensions.ts`):**
  - Up to **2 approved extensions per permit**, **15m–4h** per request, one `PENDING` request at a time, approved by a non-self `SAFETY_OFFICER` or `ADMIN`.
- **SIMOPS conflict detection (`src/lib/conflicts.ts`):**
  - Flags overlapping `HOT_WORK` ↔ `CONFINED_SPACE` permits in the same plant area during form review, on `/permits` list badges, and on `/permits/[id]` banners.
  - Hard-blocks (`409`) activating, resuming, or extending a permit into a live (`ACTIVE`/`SUSPENDED`) conflicting permit in the same area.
- **QR badges, signatures & mobile field view:**
  - Server-generated QR code PNG (`qrcode`) per permit linking to `/permits/[id]`, print-ready layout, and glove-friendly `/permits/[id]/badge` view (`≥48px` tap targets).
  - Pointer-event HTML5 `<canvas>` signature pad (`SignaturePad.tsx`) persisted on approvals and closure steps (strict `data:image/png;base64,` validation, 100 KB cap).

---

## Tech Stack

| Layer | Technology |
| --- | --- |
| Framework | Next.js `16.5.3` (App Router, Turbopack, `cacheComponents`, `partialPrefetching`) |
| UI | React `19.3.1`, TypeScript `6.0.3`, Tailwind CSS `4.3.5` |
| Database & ORM | PostgreSQL (Neon), Prisma `7.10.1` (`prisma-client` generator + `@prisma/adapter-pg` + `pg`) |
| Auth & Validation | `jose` (`HS256` HttpOnly JWT cookie), `bcryptjs`, `zod` |
| QR & Testing | `qrcode` `1.5.4`, Vitest `5.1.2` |

---

## Clean-Machine Local Setup

### Prerequisites
- Node.js `22+` (developed on `26.13.0`)
- PostgreSQL 15+ (either local via Docker Desktop or a Neon project)

### Steps
1. **Install dependencies** (automatically runs `prisma generate` via `postinstall`):
   ```bash
   npm install
   ```
2. **Configure environment variables:**
   Copy `.env.example` to `.env` and fill in the values:
   - `DATABASE_URL` — pooled Postgres URL (or local Docker URL)
   - `DATABASE_URL_UNPOOLED` — optional direct Postgres URL for Prisma Migrate on Neon
   - `JWT_SECRET` — long random signing secret for session cookies
   - `CRON_SECRET` — shared Bearer secret for `/api/cron/expire`
3. **Start Postgres** (if using local Docker):
   ```bash
   docker compose up -d
   ```
4. **Apply migrations & seed demo data** (idempotent—safe to re-run):
   ```bash
   npm run db:migrate
   npm run db:seed
   ```
5. **Run locally:**
   ```bash
   npm run dev
   ```
   Open `http://localhost:3000`.

### Verification Commands
```bash
npm test         # Vitest unit tests (state machine, RBAC, conflicts, extensions, signatures, extensibility)
npm run lint     # ESLint
npm run build    # prisma generate && next build
```

---

## Demo Accounts

All demo users share the password **`demo1234`**:

| Role | Name | Email | Scope |
| --- | --- | --- | --- |
| `REQUESTER` | Ravi Kumar | `requester@opmaint.demo` | Creates, edits, activates, closes own permits |
| `AREA_OWNER` | Meera Nair | `areaowner@opmaint.demo` | Assigned to **Boiler Bay** (Chennai Plant 1) only |
| `SAFETY_OFFICER` | Arjun Menon | `safety@opmaint.demo` | Approves, suspends/resumes, decides extensions, verifies closure |
| `ADMIN` | Priya Sharma | `admin@opmaint.demo` | Full oversight (still blocked from self-approval & self-verification) |

### Suggested Walkthrough (Seeded Data)
`npm run db:seed` creates **2 plants, 4 areas, 6 equipment items, 4 users, and 10 permits covering all 10 statuses**:
- **`PTW-2026-0001` (`ACTIVE`, `HOT_WORK`, Boiler Bay):** Expires in **+75m** (*Expiring Within 2h* spotlight), includes work logs and a `PENDING` `+2h` extension request for the Safety Officer.
- **`PTW-2026-0002` (`DRAFT`, `CONFINED_SPACE`, Tank Farm):** Ready to edit via the adaptive multi-step form and submit.
- **`PTW-2026-0003` (`PENDING_APPROVAL`, `CONFINED_SPACE`, Boiler Bay):** Overlaps `PTW-2026-0001` (live **SIMOPS Conflict** warning and visible in `/approvals`).
- **`PTW-2026-0004` (`APPROVED`, `LOTO`, Substation Bay):** Planned start is **+2h** (demonstrates early-activation rejection).
- **`PTW-2026-0005` (`SUSPENDED`, `WORKING_AT_HEIGHT`, Boiler Bay):** High-wind pause showing the suspended countdown banner.
- **`PTW-2026-0006` (`EXPIRED`, `HOT_WORK`, Press Line A):** Displays `System · Auto-Expiry` in the audit timeline.
- **`PTW-2026-0007` (`CLOSED`, `CONFINED_SPACE`, Tank Farm):** Ready for Step 2 verification under `/permits/[id]/closure`.
- **`PTW-2026-0008` (`CLOSED_VERIFIED`, `LOTO`, Press Line A):** Completed 2-step handback trail.
- **`PTW-2026-0009` (`REJECTED`, `WORKING_AT_HEIGHT`, Tank Farm):** Rejection record and reason banner.
- **`PTW-2026-0010` (`CANCELLED`, `HOT_WORK`, Substation Bay):** Deferred cancellation record.

---

## Key Screens & Routes

| Route | Purpose |
| --- | --- |
| `/login` | Email/password login backed by HttpOnly JWT cookie |
| `/permits` | Dashboard with 4 spotlight cards (**Active**, **Expiring Within 2h**, **Awaiting My Approval**, **Awaiting Handback Check**), URL-synced filters, and SIMOPS conflict badges |
| `/approvals` | Redirects to `/permits?myApprovals=true` (scoped approval queue) |
| `/permits/new` | 4-step adaptive permit creator driven by `PERMIT_TYPE_REGISTRY` with live conflict preview |
| `/permits/[id]` | Full permit detail, live countdown, conflict banner, role-filtered actions, work logs, extensions, QR badge, approval trail, and audit timeline |
| `/permits/[id]/edit` | Resume `DRAFT` or submit audited post-submission edits (reason required) |
| `/permits/[id]/closure` | Two-step closure & Safety Officer handback checklist with canvas signatures |
| `/permits/[id]/badge` | Glove-friendly mobile & printable field badge with QR code |
| `/api/cron/expire` | `GET`/`POST` scheduled expiry sweep protected by `Authorization: Bearer $CRON_SECRET` |

---

## Architecture & Design Decisions

1. **Shared entity + schema registry over per-type tables:** Storing type-specific safety payloads in `permits.type_data` validated by Zod schemas in `src/lib/permit-registry.ts` keeps core workflow, queries, audit diffs, and dynamic form rendering unchanged when adding a new permit type.
   ```ts
   // Adding a 5th type (verified in tests/permit-extensibility.test.ts):
   const registry = createPermitRegistry(listPermitTypes());
   registerPermitType(registry, excavationDefinition);
   ```
2. **Nullable `audit_logs.actor_id` for system events:** Automated expiry events record `actorId: null` and render as `System · Auto-Expiry` rather than misattributing system actions to a human user or adding a fake account.
3. **Lazy expiry + daily cron (`vercel.json`):** Vercel Hobby limits cron frequency to once daily (`0 0 * * *`), so `expireStalePermits()` runs lazily on reads and mutations for real-time enforcement while `/api/cron/expire` sweeps idle databases (and can be pinged every 5 minutes on Vercel Pro or via an external scheduler).
4. **Client/Proxy boundary splits:** Pure helpers live in `src/lib/conflict-utils.ts` and `src/lib/session-constants.ts` so Prisma/`pg` never leak into Client Components or Next.js 16 `src/proxy.ts`.
5. **Strict TLS normalization (`src/lib/db-url.ts`):** Upgrades legacy `sslmode=prefer|require|verify-ca` URLs to `sslmode=verify-full` unless `uselibpqcompat=true` is explicitly set, keeping `pg` v8/v9 TLS guarantees strict and warning-free.
6. **Notification stub (`src/lib/notifications.ts`):** Logs intended recipients and summaries to server stdout instead of dispatching real email/SMS/push messages (per scope).

---

## Out of Scope (Not Built by Design)

- Offline sync / background queues
- WebSockets / live push updates
- Real email, SMS, or push delivery (logged via `notifyPermitEvent` stub)
- File / photo uploads (canvas signatures are small inline PNG data URLs capped at 100 KB)
- Multi-tenancy, billing, or marketing landing page

---

## Deployment (Vercel + Neon)

1. Push this repository to GitHub and import it into Vercel.
2. Add environment variables in Vercel Project Settings:
   - `DATABASE_URL` (Neon pooled URL)
   - `DATABASE_URL_UNPOOLED` (Neon direct URL)
   - `JWT_SECRET` (random 32+ char secret)
   - `CRON_SECRET` (random secret; Vercel automatically sends it as a Bearer token to `/api/cron/expire`)
3. Run migrations and seed against the production database once:
   ```bash
   npm run db:migrate
   npm run db:seed
   ```
4. `package.json` runs `prisma generate` in both `postinstall` and `build`, so clean Vercel builds compile without committing `src/generated/prisma`.

---

## Known Limits & Next Steps

- **Area Owner scope:** Each `AREA_OWNER` currently maps to one `assignedAreaId`; a join table would support multi-area owners.
- **No password-reset or user-admin UI:** Demo accounts are managed via `prisma/seed.ts`.
- **Inline signatures:** Canvas signatures are stored as base64 PNG strings (capped at 100 KB) instead of object storage.
- **Cron cadence on free tier:** `vercel.json` uses `0 0 * * *` for Vercel Hobby compatibility; real-time expiry is enforced lazily on API/page hits.
- **Transitive CLI advisories:** `npm audit --omit=dev` flags 4 high advisories (`effect` and `mysql2`) pulled in only by `prisma@7.10.1` CLI internals (this app uses PostgreSQL, not MySQL). Resolving them requires a breaking major jump to Prisma 8, deferred to keep `@prisma/client` and `@prisma/adapter-pg` matched on `7.10.1`.
- **Future improvements:** External notification provider integration, PDF permit export, Playwright E2E coverage, and multi-area owner assignment.

---

## Tests

`npm test` runs **27 unit tests across 5 Vitest files**:
- `tests/state-machine.test.ts` — transition matrix, terminal locks, distinct-approver quorum, activation window, suspended expiry.
- `tests/permissions.test.ts` — self-approval blocks across all roles, Step 1/Step 2 closure separation, area scoping, role limits.
- `tests/extensions-and-conflicts.test.ts` — extension bounds/caps, SIMOPS overlap/boundary helpers, signature PNG validation.
- `tests/permit-extensibility.test.ts` — registering a 5th permit type (`EXCAVATION`), duplicate guards, per-field audit diff calculation.
- `tests/db-url.test.ts` — Postgres `sslmode` normalization rules.

---

## AI Usage Disclosure

AI coding assistance (Google Antigravity / Gemini) was used during development to accelerate scaffolding, look up breaking changes in Next.js 16 and Prisma 7, implement boilerplate routes/components, write unit tests, and double-check security/concurrency edge cases. Every migration, permission rule, state-machine invariant, build, and live smoke-test scenario was reviewed and verified locally against Neon PostgreSQL.
