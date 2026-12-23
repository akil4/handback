-- AlterTable
ALTER TABLE "permits" ADD COLUMN     "area_clean_confirmed" BOOLEAN NOT NULL DEFAULT false,
ADD COLUMN     "closed_at" TIMESTAMPTZ(6),
ADD COLUMN     "closed_by_id" TEXT,
ADD COLUMN     "completion_notes" TEXT,
ADD COLUMN     "verification_notes" TEXT,
ADD COLUMN     "verified_at" TIMESTAMPTZ(6),
ADD COLUMN     "verified_by_id" TEXT;

-- CreateTable
CREATE TABLE "work_logs" (
    "id" TEXT NOT NULL,
    "permit_id" TEXT NOT NULL,
    "logged_by_id" TEXT NOT NULL,
    "entry_type" TEXT NOT NULL,
    "worker_name" TEXT NOT NULL,
    "notes" TEXT NOT NULL,
    "recorded_at" TIMESTAMPTZ(6) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "work_logs_pkey" PRIMARY KEY ("id")
);

-- CreateIndex
CREATE INDEX "work_logs_permit_id_recorded_at_idx" ON "work_logs"("permit_id", "recorded_at");

-- CreateIndex
CREATE INDEX "work_logs_logged_by_id_idx" ON "work_logs"("logged_by_id");

-- CreateIndex
CREATE INDEX "permits_closed_by_id_idx" ON "permits"("closed_by_id");

-- CreateIndex
CREATE INDEX "permits_verified_by_id_idx" ON "permits"("verified_by_id");

-- AddForeignKey
ALTER TABLE "permits" ADD CONSTRAINT "permits_closed_by_id_fkey" FOREIGN KEY ("closed_by_id") REFERENCES "users"("id") ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "permits" ADD CONSTRAINT "permits_verified_by_id_fkey" FOREIGN KEY ("verified_by_id") REFERENCES "users"("id") ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "work_logs" ADD CONSTRAINT "work_logs_permit_id_fkey" FOREIGN KEY ("permit_id") REFERENCES "permits"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "work_logs" ADD CONSTRAINT "work_logs_logged_by_id_fkey" FOREIGN KEY ("logged_by_id") REFERENCES "users"("id") ON DELETE RESTRICT ON UPDATE CASCADE;
