-- CreateTable
CREATE TABLE "plants" (
    "id" TEXT NOT NULL,
    "code" TEXT NOT NULL,
    "name" TEXT NOT NULL,
    "location" TEXT NOT NULL,
    "created_at" TIMESTAMPTZ(6) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updated_at" TIMESTAMPTZ(6) NOT NULL,

    CONSTRAINT "plants_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "areas" (
    "id" TEXT NOT NULL,
    "code" TEXT NOT NULL,
    "name" TEXT NOT NULL,
    "plant_id" TEXT NOT NULL,
    "created_at" TIMESTAMPTZ(6) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updated_at" TIMESTAMPTZ(6) NOT NULL,

    CONSTRAINT "areas_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "equipment" (
    "id" TEXT NOT NULL,
    "tag" TEXT NOT NULL,
    "name" TEXT NOT NULL,
    "area_id" TEXT NOT NULL,
    "created_at" TIMESTAMPTZ(6) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updated_at" TIMESTAMPTZ(6) NOT NULL,

    CONSTRAINT "equipment_pkey" PRIMARY KEY ("id")
);

-- CreateIndex
CREATE UNIQUE INDEX "plants_code_key" ON "plants"("code");

-- CreateIndex
CREATE UNIQUE INDEX "plants_name_key" ON "plants"("name");

-- CreateIndex
CREATE INDEX "areas_plant_id_idx" ON "areas"("plant_id");

-- CreateIndex
CREATE UNIQUE INDEX "areas_plant_id_code_key" ON "areas"("plant_id", "code");

-- CreateIndex
CREATE UNIQUE INDEX "areas_plant_id_name_key" ON "areas"("plant_id", "name");

-- CreateIndex
CREATE UNIQUE INDEX "equipment_tag_key" ON "equipment"("tag");

-- CreateIndex
CREATE INDEX "equipment_area_id_idx" ON "equipment"("area_id");

-- AddForeignKey
ALTER TABLE "areas" ADD CONSTRAINT "areas_plant_id_fkey" FOREIGN KEY ("plant_id") REFERENCES "plants"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "equipment" ADD CONSTRAINT "equipment_area_id_fkey" FOREIGN KEY ("area_id") REFERENCES "areas"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AlterTable: add nullable assigned_area_id on users
ALTER TABLE "users" ADD COLUMN "assigned_area_id" TEXT;

-- CreateIndex
CREATE INDEX "users_assigned_area_id_idx" ON "users"("assigned_area_id");

-- AddForeignKey
ALTER TABLE "users" ADD CONSTRAINT "users_assigned_area_id_fkey" FOREIGN KEY ("assigned_area_id") REFERENCES "areas"("id") ON DELETE SET NULL ON UPDATE CASCADE;

-- AlterTable: add nullable equipment_id on permits before backfilling
ALTER TABLE "permits" ADD COLUMN "equipment_id" TEXT;

-- Backfill plants from existing flat permit strings
INSERT INTO "plants" ("id", "code", "name", "location", "updated_at")
SELECT
    'plt_' || substr(md5(src."plant"), 1, 16),
    upper(trim(both '-' from regexp_replace(src."plant", '[^A-Za-z0-9]+', '-', 'g'))),
    src."plant",
    src."plant",
    CURRENT_TIMESTAMP
FROM (SELECT DISTINCT "plant" FROM "permits") AS src
ON CONFLICT ("name") DO NOTHING;

-- Backfill areas from existing flat permit strings
INSERT INTO "areas" ("id", "code", "name", "plant_id", "updated_at")
SELECT
    'area_' || substr(md5(src."plant" || ':' || src."area"), 1, 16),
    upper(trim(both '-' from regexp_replace(src."area", '[^A-Za-z0-9]+', '-', 'g'))),
    src."area",
    pl."id",
    CURRENT_TIMESTAMP
FROM (SELECT DISTINCT "plant", "area" FROM "permits") AS src
JOIN "plants" pl ON pl."name" = src."plant"
ON CONFLICT ("plant_id", "name") DO NOTHING;

-- Backfill equipment from existing flat permit strings
INSERT INTO "equipment" ("id", "tag", "name", "area_id", "updated_at")
SELECT
    'eq_' || substr(md5(src."equipment"), 1, 16),
    src."equipment",
    src."equipment",
    a."id",
    CURRENT_TIMESTAMP
FROM (SELECT DISTINCT "plant", "area", "equipment" FROM "permits") AS src
JOIN "plants" pl ON pl."name" = src."plant"
JOIN "areas" a ON a."plant_id" = pl."id" AND a."name" = src."area"
ON CONFLICT ("tag") DO NOTHING;

-- Populate permits.equipment_id
UPDATE "permits" pm
SET "equipment_id" = eq."id"
FROM "equipment" eq
WHERE eq."tag" = pm."equipment";

-- Enforce NOT NULL, index, FK, and remove legacy flat string columns
ALTER TABLE "permits"
    ALTER COLUMN "equipment_id" SET NOT NULL,
    DROP COLUMN "area",
    DROP COLUMN "equipment",
    DROP COLUMN "plant";

-- CreateIndex
CREATE INDEX "permits_equipment_id_idx" ON "permits"("equipment_id");

-- AddForeignKey
ALTER TABLE "permits" ADD CONSTRAINT "permits_equipment_id_fkey" FOREIGN KEY ("equipment_id") REFERENCES "equipment"("id") ON DELETE RESTRICT ON UPDATE CASCADE;
