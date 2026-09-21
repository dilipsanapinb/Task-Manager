-- AlterEnum
-- Placed AFTER 'TODO' so the DB's enum sort order keeps matching the board's
-- left-to-right column order (Backlog -> To Do -> Research -> In Progress ...).
ALTER TYPE "TaskStatus" ADD VALUE 'RESEARCH' AFTER 'TODO';
