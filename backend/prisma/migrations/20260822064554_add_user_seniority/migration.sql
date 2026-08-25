-- CreateEnum
CREATE TYPE "SeniorityLevel" AS ENUM ('SENIOR', 'JUNIOR', 'INTERN');

-- AlterTable
ALTER TABLE "users" ADD COLUMN     "seniority" "SeniorityLevel";
