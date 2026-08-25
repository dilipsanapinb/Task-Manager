-- CreateEnum
CREATE TYPE "ChangeApproval" AS ENUM ('PENDING', 'APPROVED', 'REJECTED');

-- AlterEnum
ALTER TYPE "Role" ADD VALUE 'REVIEWER';

-- AlterTable
ALTER TABLE "tasks" ADD COLUMN     "approvalStatus" "ChangeApproval",
ADD COLUMN     "isChangeRequest" BOOLEAN NOT NULL DEFAULT false;
