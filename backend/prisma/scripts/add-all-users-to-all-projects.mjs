/**
 * One-off maintenance script: add every user as a member of every project.
 *
 * Idempotent — uses createMany({ skipDuplicates }) against the
 * ProjectMember @@unique([projectId, userId]) constraint, so re-running it
 * only fills in what's missing.
 *
 * Run from the backend/ directory (loads DATABASE_URL from .env):
 *   node --env-file=.env prisma/scripts/add-all-users-to-all-projects.mjs
 *
 * Dry run (report only, write nothing):
 *   DRY_RUN=1 node --env-file=.env prisma/scripts/add-all-users-to-all-projects.mjs
 *
 * By default only ACTIVE users are added. Set INCLUDE_INACTIVE=1 to include
 * deactivated accounts too.
 */
import { PrismaClient } from '@prisma/client';
import { PrismaPg } from '@prisma/adapter-pg';

const prisma = new PrismaClient({
  adapter: new PrismaPg({ connectionString: process.env.DATABASE_URL }),
});
const DRY_RUN = process.env.DRY_RUN === '1';
const INCLUDE_INACTIVE = process.env.INCLUDE_INACTIVE === '1';

async function main() {
  const users = await prisma.user.findMany({
    where: INCLUDE_INACTIVE ? {} : { isActive: true },
    select: { id: true },
  });
  const projects = await prisma.project.findMany({ select: { id: true } });
  const existing = await prisma.projectMember.count();

  const desiredPairs = users.length * projects.length;

  console.log('--- add-all-users-to-all-projects ---');
  console.log(`Users (${INCLUDE_INACTIVE ? 'all' : 'active only'}): ${users.length}`);
  console.log(`Projects:                     ${projects.length}`);
  console.log(`Existing memberships:         ${existing}`);
  console.log(`Full coverage would be:       ${desiredPairs} memberships`);
  console.log(`At most this many to add:     ${desiredPairs - existing}`);

  if (users.length === 0 || projects.length === 0) {
    console.log('Nothing to do (no users or no projects).');
    return;
  }

  const data = [];
  for (const project of projects) {
    for (const user of users) {
      data.push({ projectId: project.id, userId: user.id });
    }
  }

  if (DRY_RUN) {
    console.log(`\nDRY_RUN=1 — no changes written.`);
    return;
  }

  // skipDuplicates relies on the @@unique([projectId, userId]) constraint,
  // so already-present memberships are left untouched.
  const result = await prisma.projectMember.createMany({
    data,
    skipDuplicates: true,
  });

  const after = await prisma.projectMember.count();
  console.log(`\nInserted new memberships:     ${result.count}`);
  console.log(`Total memberships now:        ${after}`);
  console.log('Done.');
}

main()
  .catch((err) => {
    console.error('Failed:', err);
    process.exitCode = 1;
  })
  .finally(() => prisma.$disconnect());
