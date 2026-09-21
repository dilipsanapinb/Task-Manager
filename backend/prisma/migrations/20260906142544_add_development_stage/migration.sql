-- CreateEnum
CREATE TYPE "DevelopmentStage" AS ENUM ('DEPENDENT', 'GUIDED', 'COLLABORATIVE', 'INDEPENDENT', 'MODULE_OWNER');

-- AlterTable
ALTER TABLE "users" ADD COLUMN     "developmentStage" "DevelopmentStage";
