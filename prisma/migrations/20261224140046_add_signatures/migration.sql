-- AlterTable
ALTER TABLE "permit_approvals" ADD COLUMN     "signature_data" TEXT;

-- AlterTable
ALTER TABLE "permits" ADD COLUMN     "closer_signature" TEXT,
ADD COLUMN     "verifier_signature" TEXT;
