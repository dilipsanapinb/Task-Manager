-- AlterTable
ALTER TABLE "tasks" ADD COLUMN     "sequenceNumber" SERIAL NOT NULL;

-- CreateIndex
CREATE UNIQUE INDEX "tasks_sequenceNumber_key" ON "tasks"("sequenceNumber");
