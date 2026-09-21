-- CreateEnum
CREATE TYPE "BlockerCategory" AS ENUM ('CLARITY', 'TECHNICAL', 'DEPENDENCY', 'CONTEXT_SWITCHING', 'CONFIDENCE', 'OTHER');

-- AlterEnum
ALTER TYPE "TaskType" ADD VALUE 'RESEARCH';

-- AlterTable
ALTER TABLE "tasks" ADD COLUMN     "blockerCategory" "BlockerCategory";

-- CreateTable
CREATE TABLE "module_areas" (
    "id" TEXT NOT NULL,
    "name" TEXT NOT NULL,
    "description" TEXT,
    "ownerId" TEXT,
    "projectId" TEXT,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "module_areas_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "module_area_members" (
    "id" TEXT NOT NULL,
    "moduleAreaId" TEXT NOT NULL,
    "userId" TEXT NOT NULL,
    "addedAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "module_area_members_pkey" PRIMARY KEY ("id")
);

-- CreateIndex
CREATE UNIQUE INDEX "module_area_members_moduleAreaId_userId_key" ON "module_area_members"("moduleAreaId", "userId");

-- AddForeignKey
ALTER TABLE "module_areas" ADD CONSTRAINT "module_areas_ownerId_fkey" FOREIGN KEY ("ownerId") REFERENCES "users"("id") ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "module_areas" ADD CONSTRAINT "module_areas_projectId_fkey" FOREIGN KEY ("projectId") REFERENCES "projects"("id") ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "module_area_members" ADD CONSTRAINT "module_area_members_moduleAreaId_fkey" FOREIGN KEY ("moduleAreaId") REFERENCES "module_areas"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "module_area_members" ADD CONSTRAINT "module_area_members_userId_fkey" FOREIGN KEY ("userId") REFERENCES "users"("id") ON DELETE CASCADE ON UPDATE CASCADE;
