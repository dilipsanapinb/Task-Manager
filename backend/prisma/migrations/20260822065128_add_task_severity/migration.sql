-- CreateEnum
CREATE TYPE "BugSeverity" AS ENUM ('SEV1', 'SEV2', 'SEV3', 'SEV4');

-- AlterTable
ALTER TABLE "tasks" ADD COLUMN     "severity" "BugSeverity";
