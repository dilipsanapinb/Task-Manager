import {
  BadRequestException,
  ForbiddenException,
  Injectable,
} from '@nestjs/common';
import { Priority, Role, TaskType } from '@prisma/client';
import { TasksService } from '../tasks/tasks.service';
import { UsersService } from '../users/users.service';

// The structured product-exploration exercise from the team plan (section 6):
// what every new joiner should produce before being handed real work. Doubles
// as the task's acceptance criteria so the intern-readiness gate is satisfied.
const EXPLORATION_ACCEPTANCE_CRITERIA = `- [ ] Product understanding: explain the problem the product solves, its users, and major modules
- [ ] Architecture understanding: frontend, backend, database, APIs, authentication/authorization, integrations
- [ ] Module exploration: identify the modules explored and explain their functionality
- [ ] Issues identified: bugs, UI issues, performance problems, missing validations, duplicate functionality, code-quality concerns
- [ ] Improvement opportunities: propose at least five concrete improvements`;

const ONBOARDING_BRIEF = `**Onboarding & product exploration**

Before you're assigned major implementation work, complete this structured exploration so we can review your understanding together. Work through the checklist below and capture your findings in the task comments (or a linked doc).

**Phase 1 — Development workflow:** GitHub workflow, branching, pull requests, code review, collaboration practices.
**Phase 2 — AI-assisted development:** effective and responsible use of AI coding tools, prompt engineering, understanding/validating AI-generated code. Rule: never merge AI-generated code without understanding, testing and reviewing it.
**Phase 3 — Product knowledge transfer:** product purpose, user flows, major modules, tech stack, system/frontend/backend architecture, database structure, API communication.

When the checklist is complete, we'll hold a short exploration review.`;

// Order matters — mirrors the onboarding phases then the required exploration
// outputs, and finishes with the review that closes the exercise.
const ONBOARDING_CHECKLIST = [
  'Phase 1 — GitHub workflow & PR process understood',
  'Phase 2 — AI-assisted development practices understood',
  'Phase 3 — Product knowledge transfer complete',
  'Product understanding documented',
  'Architecture understanding documented',
  'Modules explored and documented',
  'Issues identified (bugs, UI, performance, validation, duplication, quality)',
  'At least five improvement opportunities proposed',
  'Exploration review completed with mentor',
];

@Injectable()
export class OnboardingService {
  constructor(
    private tasksService: TasksService,
    private usersService: UsersService,
  ) {}

  /**
   * Provision the structured product-exploration exercise for a new joiner as
   * a real, trackable task: assigned to them, managed by the person setting it
   * up, pre-filled with the exploration brief + acceptance criteria, and
   * seeded with the onboarding checklist instead of the usual DoD template.
   */
  async provision(
    actingUser: { id: string; role: Role; workspaceId: string },
    targetUserId: string,
  ) {
    if (actingUser.role !== Role.ADMIN && actingUser.role !== Role.TEAM_LEAD) {
      throw new ForbiddenException('Only a manager or admin can provision onboarding');
    }

    // findById throws NotFound if the user doesn't exist.
    const target = await this.usersService.findById(targetUserId);
    if (!target.isActive) {
      throw new BadRequestException('Cannot provision onboarding for a deactivated user');
    }

    return this.tasksService.create(
      {
        title: `Onboarding & product exploration — ${target.name}`,
        description: ONBOARDING_BRIEF,
        acceptanceCriteria: EXPLORATION_ACCEPTANCE_CRITERIA,
        assigneeIds: [targetUserId],
        managerId: actingUser.id,
        priority: Priority.MEDIUM,
        type: TaskType.TASK,
      },
      actingUser,
      { checklistLabels: ONBOARDING_CHECKLIST },
    );
  }
}
