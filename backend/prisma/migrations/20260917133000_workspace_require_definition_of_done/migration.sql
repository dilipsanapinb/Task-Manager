-- Definition of Done becomes a per-workspace practice instead of a global one.
-- Off by default, so a newly created workspace never inherits the checklist.
ALTER TABLE "workspaces"
  ADD COLUMN "requireDefinitionOfDone" BOOLEAN NOT NULL DEFAULT false;

-- Developers is the workspace that actually practises it today.
UPDATE "workspaces" SET "requireDefinitionOfDone" = true WHERE "slug" = 'developers';
