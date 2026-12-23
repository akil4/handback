-- CreateEnum
CREATE TYPE "ExtensionStatus" AS ENUM ('PENDING', 'APPROVED', 'REJECTED');

-- AlterTable
ALTER TABLE "permits" ADD COLUMN     "extension_count" INTEGER NOT NULL DEFAULT 0;

-- CreateTable
CREATE TABLE "permit_extensions" (
    "id" TEXT NOT NULL,
    "permit_id" TEXT NOT NULL,
    "requested_by_id" TEXT NOT NULL,
    "previous_end" TIMESTAMPTZ(6) NOT NULL,
    "requested_end" TIMESTAMPTZ(6) NOT NULL,
    "reason" TEXT NOT NULL,
    "status" "ExtensionStatus" NOT NULL DEFAULT 'PENDING',
    "decided_by_id" TEXT,
    "decision_note" TEXT,
    "decided_at" TIMESTAMPTZ(6),
    "created_at" TIMESTAMPTZ(6) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "permit_extensions_pkey" PRIMARY KEY ("id")
);

-- CreateIndex
CREATE INDEX "permit_extensions_permit_id_created_at_idx" ON "permit_extensions"("permit_id", "created_at");

-- CreateIndex
CREATE INDEX "permit_extensions_requested_by_id_idx" ON "permit_extensions"("requested_by_id");

-- CreateIndex
CREATE INDEX "permit_extensions_decided_by_id_idx" ON "permit_extensions"("decided_by_id");

-- CreateIndex
CREATE INDEX "permit_extensions_status_idx" ON "permit_extensions"("status");

-- AddForeignKey
ALTER TABLE "permit_extensions" ADD CONSTRAINT "permit_extensions_permit_id_fkey" FOREIGN KEY ("permit_id") REFERENCES "permits"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "permit_extensions" ADD CONSTRAINT "permit_extensions_requested_by_id_fkey" FOREIGN KEY ("requested_by_id") REFERENCES "users"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "permit_extensions" ADD CONSTRAINT "permit_extensions_decided_by_id_fkey" FOREIGN KEY ("decided_by_id") REFERENCES "users"("id") ON DELETE SET NULL ON UPDATE CASCADE;
