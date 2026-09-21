-- Multi-tenancy: introduce workspaces and assign all existing data to a
-- seeded default "Developers" workspace. Hand-edited from the generated diff
-- so the required workspaceId columns backfill instead of failing on the
-- existing (non-empty) tables.

-- CreateTable
CREATE TABLE "workspaces" (
    "id" TEXT NOT NULL,
    "name" TEXT NOT NULL,
    "slug" TEXT NOT NULL,
    "isDefault" BOOLEAN NOT NULL DEFAULT false,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "workspaces_pkey" PRIMARY KEY ("id")
);

-- CreateIndex
CREATE UNIQUE INDEX "workspaces_slug_key" ON "workspaces"("slug");

-- Seed the default "Developers" workspace (fixed id so it's referenceable).
INSERT INTO "workspaces" ("id", "name", "slug", "isDefault", "createdAt", "updatedAt")
VALUES ('workspace_developers', 'Developers', 'developers', true, CURRENT_TIMESTAMP, CURRENT_TIMESTAMP);

-- AlterTable: add columns nullable first, backfill, then enforce NOT NULL.
ALTER TABLE "users" ADD COLUMN "workspaceId" TEXT;
ALTER TABLE "teams" ADD COLUMN "workspaceId" TEXT;
ALTER TABLE "projects" ADD COLUMN "workspaceId" TEXT;
ALTER TABLE "tasks" ADD COLUMN "workspaceId" TEXT;

UPDATE "users" SET "workspaceId" = 'workspace_developers' WHERE "workspaceId" IS NULL;
UPDATE "teams" SET "workspaceId" = 'workspace_developers' WHERE "workspaceId" IS NULL;
UPDATE "projects" SET "workspaceId" = 'workspace_developers' WHERE "workspaceId" IS NULL;
UPDATE "tasks" SET "workspaceId" = 'workspace_developers' WHERE "workspaceId" IS NULL;

ALTER TABLE "users" ALTER COLUMN "workspaceId" SET NOT NULL;
ALTER TABLE "teams" ALTER COLUMN "workspaceId" SET NOT NULL;
ALTER TABLE "projects" ALTER COLUMN "workspaceId" SET NOT NULL;
ALTER TABLE "tasks" ALTER COLUMN "workspaceId" SET NOT NULL;

-- CreateIndex
CREATE INDEX "tasks_workspaceId_idx" ON "tasks"("workspaceId");

-- AddForeignKey
ALTER TABLE "users" ADD CONSTRAINT "users_workspaceId_fkey" FOREIGN KEY ("workspaceId") REFERENCES "workspaces"("id") ON DELETE RESTRICT ON UPDATE CASCADE;
ALTER TABLE "teams" ADD CONSTRAINT "teams_workspaceId_fkey" FOREIGN KEY ("workspaceId") REFERENCES "workspaces"("id") ON DELETE RESTRICT ON UPDATE CASCADE;
ALTER TABLE "projects" ADD CONSTRAINT "projects_workspaceId_fkey" FOREIGN KEY ("workspaceId") REFERENCES "workspaces"("id") ON DELETE RESTRICT ON UPDATE CASCADE;
ALTER TABLE "tasks" ADD CONSTRAINT "tasks_workspaceId_fkey" FOREIGN KEY ("workspaceId") REFERENCES "workspaces"("id") ON DELETE RESTRICT ON UPDATE CASCADE;
