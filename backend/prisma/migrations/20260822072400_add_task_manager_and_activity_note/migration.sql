-- AlterTable
ALTER TABLE "task_activity" ADD COLUMN     "note" TEXT;

-- AlterTable
ALTER TABLE "tasks" ADD COLUMN     "managerId" TEXT;

-- AddForeignKey
ALTER TABLE "tasks" ADD CONSTRAINT "tasks_managerId_fkey" FOREIGN KEY ("managerId") REFERENCES "users"("id") ON DELETE SET NULL ON UPDATE CASCADE;
