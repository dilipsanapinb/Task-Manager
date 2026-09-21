import {
  BadRequestException,
  ForbiddenException,
  Injectable,
  NotFoundException,
} from '@nestjs/common';
import {
  ActivitySource,
  ChangeApproval,
  Prisma,
  Priority,
  Role,
  Task,
  TaskStatus,
  TaskType,
  NotificationType,
} from '@prisma/client';
import { PrismaService } from '../prisma/prisma.service';
import { NotificationsService } from '../notifications/notifications.service';
import { UsersService } from '../users/users.service';
import { CreateTaskDto } from './dto/create-task.dto';
import { UpdateTaskDto } from './dto/update-task.dto';

export type TaskView = 'today' | 'upcoming' | 'overdue';

const PUBLIC_USER_SELECT = {
  id: true,
  email: true,
  name: true,
  role: true,
  avatarUrl: true,
  isActive: true,
} satisfies Prisma.UserSelect;

const TASK_INCLUDE = {
  assignees: { include: { user: { select: PUBLIC_USER_SELECT } } },
  creator: { select: PUBLIC_USER_SELECT },
  manager: { select: PUBLIC_USER_SELECT },
  parentTask: { select: { id: true, title: true } },
  project: true,
  team: { select: { id: true, name: true } },
  tags: true,
  _count: { select: { subtasks: true } },
} satisfies Prisma.TaskInclude;

const TASK_DETAIL_INCLUDE = {
  assignees: { include: { user: { select: PUBLIC_USER_SELECT } } },
  creator: { select: PUBLIC_USER_SELECT },
  manager: { select: PUBLIC_USER_SELECT },
  parentTask: { select: { id: true, title: true } },
  project: true,
  team: { select: { id: true, name: true } },
  tags: true,
  comments: {
    include: { user: { select: PUBLIC_USER_SELECT } },
    orderBy: { createdAt: 'asc' },
  },
  activities: {
    include: { user: { select: PUBLIC_USER_SELECT } },
    orderBy: { createdAt: 'desc' },
  },
  subtasks: {
    include: {
      assignees: { include: { user: { select: PUBLIC_USER_SELECT } } },
      manager: { select: PUBLIC_USER_SELECT },
    },
    orderBy: { createdAt: 'asc' },
  },
  checklistItems: { orderBy: { position: 'asc' } },
  // Lets the task detail UI hide the Definition of Done section entirely in a
  // workspace that hasn't opted in, without having to resolve the current
  // workspace itself.
  workspace: { select: { requireDefinitionOfDone: true } },
} satisfies Prisma.TaskInclude;

// Definition-of-Done checklist templates, seeded onto a task when it's
// created (keyed by TaskType). Straight from the team plan's DoD section:
// a task isn't "done" just because code was written. A task can't move to
// DONE until every seeded item is checked (see update()'s DONE gate).
const DOD_TEMPLATES: Record<TaskType, string[]> = {
  TASK: [
    'Requirement understood',
    'Implementation complete',
    'Code tested',
    'Pull request created',
    'Code reviewed',
    'Documentation updated',
    'QA complete',
  ],
  FEATURE: [
    'Requirement understood',
    'Implementation complete',
    'Code tested',
    'Pull request created',
    'Code reviewed',
    'Documentation updated',
    'QA complete',
    'Deployed successfully',
  ],
  BUG: [
    'Root cause identified',
    'Fix implemented',
    'Regression test added',
    'Pull request created',
    'Code reviewed',
    'QA verified',
  ],
  CHANGE: [
    'Change understood',
    'Implementation complete',
    'Code tested',
    'Pull request created',
    'Code reviewed',
    'QA complete',
  ],
  // The team plan's research framework (section 12) as a checklist.
  RESEARCH: [
    'Problem defined',
    'Existing solutions surveyed',
    'Possible approaches described',
    'Technical analysis done (architecture, deps, complexity, effort)',
    'Advantages & limitations documented',
    'Recommendation made',
    'Proof of concept (where appropriate)',
  ],
};

/** Dedupe tag names case-insensitively while preserving the casing of the first occurrence. */
function dedupeTagNames(tags?: string[]): string[] {
  if (!tags || tags.length === 0) return [];
  const seen = new Set<string>();
  const result: string[] = [];
  for (const raw of tags) {
    const name = raw.trim();
    if (!name) continue;
    const key = name.toLowerCase();
    if (seen.has(key)) continue;
    seen.add(key);
    result.push(name);
  }
  return result;
}

function dedupeIds(ids?: string[]): string[] {
  return Array.from(new Set((ids ?? []).filter((id) => !!id)));
}

function setsEqual(a: string[], b: string[]): boolean {
  if (a.length !== b.length) return false;
  const bSet = new Set(b);
  return a.every((id) => bSet.has(id));
}

/**
 * Which tasks a user is allowed to see on the board/list, independent of
 * whatever assigneeId/teamId filters they also pass — those narrow this
 * scope further, they never widen it. ADMIN sees everything. TEAM_LEAD sees
 * tasks they manage plus their own (created or assigned). Everyone else
 * (MEMBER, REVIEWER) sees only their own (created or assigned) — never
 * another user's tasks. Everyone, regardless of role, additionally sees
 * tasks assigned to a *team* they belong to (Task.teamId) — that's a
 * visibility grant only, not an edit grant; see update()'s isPrivileged.
 */
function taskVisibilityScope(actingUser: {
  id: string;
  role: Role;
  workspaceId: string;
}): Prisma.TaskWhereInput {
  // Workspace isolation is the outermost, non-negotiable filter — every
  // visibility branch below is ANDed with it.
  const workspaceId = actingUser.workspaceId;
  const teamTasks: Prisma.TaskWhereInput = {
    team: { members: { some: { userId: actingUser.id } } },
  };
  if (actingUser.role === Role.ADMIN) {
    return { workspaceId };
  }
  const ownTasks: Prisma.TaskWhereInput[] = [
    { creatorId: actingUser.id },
    { assignees: { some: { userId: actingUser.id } } },
    teamTasks,
  ];
  if (actingUser.role === Role.TEAM_LEAD) {
    return { workspaceId, OR: [{ managerId: actingUser.id }, ...ownTasks] };
  }
  return { workspaceId, OR: ownTasks };
}

function getDayBoundaries() {
  const startOfToday = new Date();
  startOfToday.setHours(0, 0, 0, 0);
  const startOfTomorrow = new Date(startOfToday);
  startOfTomorrow.setDate(startOfTomorrow.getDate() + 1);
  return { startOfToday, startOfTomorrow };
}

@Injectable()
export class TasksService {
  constructor(
    private prisma: PrismaService,
    private notificationsService: NotificationsService,
    private usersService: UsersService,
  ) {}

  /**
   * Task-readiness gate: you can't hand a task to an intern without spelling
   * out what "done" looks like. If any assignee has seniority INTERN and the
   * task has no acceptance criteria, reject it. Non-intern assignees (or an
   * unassigned task) are unaffected — this is a guard-rail for the least
   * experienced, not friction for everyone.
   */
  private async enforceInternReadiness(
    assigneeIds: string[],
    acceptanceCriteria: string | null | undefined,
  ): Promise<void> {
    if (!assigneeIds.length) return;
    if (acceptanceCriteria && acceptanceCriteria.trim()) return;
    const internCount = await this.prisma.user.count({
      where: { id: { in: assigneeIds }, seniority: 'INTERN' },
    });
    if (internCount > 0) {
      throw new BadRequestException(
        'Add acceptance criteria before assigning this task to an intern — a task handed to an intern needs a clear definition of done.',
      );
    }
  }

  /**
   * Definition-of-Done gate for marking a task DONE: every checklist item
   * must be checked. Throws a BadRequestException naming what's left so the
   * person knows exactly what's outstanding.
   */
  /**
   * Definition of Done is opt-in per workspace (Workspace.requireDefinitionOfDone).
   * Where it's off, a task gets no checklist at all — nothing is seeded on
   * create or on a copy into that workspace — so the DONE gate below has
   * nothing to enforce there and the section stays out of the UI.
   */
  private async isDefinitionOfDoneEnabled(workspaceId: string): Promise<boolean> {
    const workspace = await this.prisma.workspace.findUnique({
      where: { id: workspaceId },
      select: { requireDefinitionOfDone: true },
    });
    return workspace?.requireDefinitionOfDone ?? false;
  }

  private async enforceDefinitionOfDone(taskId: string): Promise<void> {
    const incomplete = await this.prisma.taskChecklistItem.findMany({
      where: { taskId, isDone: false },
      orderBy: { position: 'asc' },
      select: { label: true },
    });
    if (incomplete.length > 0) {
      const remaining = incomplete.map((i) => i.label).join(', ');
      throw new BadRequestException(
        `Can't mark this task done — ${incomplete.length} Definition-of-Done item${
          incomplete.length === 1 ? '' : 's'
        } still open: ${remaining}`,
      );
    }
  }

  async create(
    dto: CreateTaskDto,
    actingUser: { id: string; role: Role; workspaceId: string },
    opts?: { source?: ActivitySource; aiConfidence?: number; checklistLabels?: string[] },
  ): Promise<Task> {
    const creatorId = actingUser.id;
    const tagNames = dedupeTagNames(dto.tags);
    const isAiGenerated = opts?.source === ActivitySource.AI;
    // Application-change requests start unassigned and locked (PENDING) until
    // an admin approves them — see approve()/reject() and the update() guard.
    const isChangeRequest = dto.isChangeRequest === true;

    let parentTask: Task | null = null;
    if (dto.parentTaskId) {
      parentTask = await this.prisma.task.findUnique({
        where: { id: dto.parentTaskId },
      });
      if (!parentTask) {
        throw new NotFoundException('Parent task not found');
      }
      if (parentTask.parentTaskId) {
        throw new BadRequestException('A subtask cannot itself have subtasks');
      }
      if (
        actingUser.role !== Role.ADMIN &&
        parentTask.managerId !== actingUser.id
      ) {
        throw new ForbiddenException(
          "Only the parent task's manager or an admin can create a subtask",
        );
      }
    }

    const assigneeIds = dedupeIds(isChangeRequest ? [] : dto.assigneeIds);

    await this.enforceInternReadiness(assigneeIds, dto.acceptanceCriteria);

    const taskType = isChangeRequest ? TaskType.CHANGE : dto.type ?? TaskType.TASK;
    // Callers (e.g. onboarding provisioning) can supply their own checklist
    // instead of the type's Definition-of-Done template. Either way, a
    // workspace that hasn't opted into Definition of Done gets no checklist.
    const dodItems = (await this.isDefinitionOfDoneEnabled(actingUser.workspaceId))
      ? opts?.checklistLabels && opts.checklistLabels.length
        ? opts.checklistLabels
        : DOD_TEMPLATES[taskType] ?? DOD_TEMPLATES[TaskType.TASK]
      : [];

    const task = await this.prisma.task.create({
      data: {
        title: dto.title,
        description: dto.description,
        background: dto.background,
        acceptanceCriteria: dto.acceptanceCriteria,
        dependencies: dto.dependencies,
        testingNotes: dto.testingNotes,
        pullRequestUrl: dto.pullRequestUrl,
        // A subtask always belongs to its parent's project — ignore whatever
        // was submitted for it rather than allow it to drift from the parent.
        projectId: parentTask ? parentTask.projectId : dto.projectId,
        teamId: dto.teamId || undefined,
        parentTaskId: dto.parentTaskId ?? null,
        assignees: assigneeIds.length
          ? { create: assigneeIds.map((userId) => ({ userId })) }
          : undefined,
        managerId: dto.managerId,
        priority: dto.priority,
        type: taskType,
        severity: dto.severity,
        startDate: dto.startDate ? new Date(dto.startDate) : undefined,
        dueDate: dto.dueDate ? new Date(dto.dueDate) : undefined,
        estimatedEffort: dto.estimatedEffort,
        workspaceId: actingUser.workspaceId,
        creatorId,
        aiGenerated: isAiGenerated,
        aiConfidence: isAiGenerated ? opts?.aiConfidence : undefined,
        isChangeRequest,
        approvalStatus: isChangeRequest ? ChangeApproval.PENDING : undefined,
        tags: tagNames.length
          ? { create: tagNames.map((name) => ({ name })) }
          : undefined,
        // Seed the Definition-of-Done checklist from the type template so the
        // DONE gate has something to enforce. Empty where the workspace hasn't
        // opted in, which leaves the task without a checklist entirely.
        checklistItems: dodItems.length
          ? { create: dodItems.map((label, position) => ({ label, position })) }
          : undefined,
      },
      include: TASK_INCLUDE,
    });

    await this.prisma.taskActivity.create({
      data: {
        taskId: task.id,
        action: 'CREATED',
        source: opts?.source ?? ActivitySource.USER,
        userId: creatorId,
      },
    });

    for (const assigneeId of assigneeIds) {
      if (assigneeId === creatorId) continue;
      await this.notificationsService.create(
        assigneeId,
        NotificationType.TASK_ASSIGNED,
        `You were assigned "${task.title}"`,
        task.id,
      );
    }

    if (dto.managerId && dto.managerId !== creatorId) {
      await this.notificationsService.create(
        dto.managerId,
        NotificationType.TASK_ASSIGNED,
        `You were made manager of "${task.title}"`,
        task.id,
      );
    }

    return task;
  }

  /**
   * Copy a task into another workspace as a brand-new, fully independent
   * task — for when work lands in one workspace but should be picked up by
   * someone in another. Nothing links the two afterwards: status, details,
   * assignees, comments and checklist progress on either side never affect
   * the other.
   *
   * Carried over: the task spec (title, description, background, acceptance
   * criteria, dependencies, testing notes), type, severity, priority, effort,
   * dates, tags, and checklist item labels (all unchecked). Deliberately NOT
   * carried over, because they belong to the source workspace or to work
   * already done there: status (starts as TODO), assignees, project, team,
   * PR link, comments, and history. The copier becomes creator and manager,
   * and assigns it in the target workspace the normal way.
   */
  async copyToWorkspace(
    id: string,
    targetWorkspaceId: string,
    actingUser: { id: string; role: Role; workspaceId: string },
  ): Promise<Task> {
    // Only a task the acting user can actually see in their current workspace.
    const source = await this.prisma.task.findFirst({
      where: { id, ...taskVisibilityScope(actingUser) },
      include: {
        tags: { select: { name: true } },
        checklistItems: { select: { label: true }, orderBy: { position: 'asc' } },
        workspace: { select: { name: true } },
      },
    });
    if (!source) {
      throw new NotFoundException('Task not found');
    }
    if (source.workspaceId === targetWorkspaceId) {
      throw new BadRequestException('This task is already in that workspace');
    }

    const target = await this.prisma.workspace.findUnique({
      where: { id: targetWorkspaceId },
      select: { id: true, name: true },
    });
    if (!target) {
      throw new NotFoundException('Workspace not found');
    }
    // Admins can copy into any workspace; everyone else only into one they
    // belong to (the same rule as switching into it).
    if (actingUser.role !== Role.ADMIN) {
      const membership = await this.prisma.workspaceMember.findUnique({
        where: { workspaceId_userId: { workspaceId: target.id, userId: actingUser.id } },
      });
      if (!membership) {
        throw new ForbiddenException('You can only copy tasks into workspaces you belong to');
      }
    }

    const copyChecklist = (await this.isDefinitionOfDoneEnabled(target.id))
      ? source.checklistItems.length
        ? source.checklistItems.map((c) => c.label)
        : DOD_TEMPLATES[source.type] ?? DOD_TEMPLATES[TaskType.TASK]
      : [];

    const copy = await this.prisma.task.create({
      data: {
        workspaceId: target.id,
        title: source.title,
        description: source.description,
        background: source.background,
        acceptanceCriteria: source.acceptanceCriteria,
        dependencies: source.dependencies,
        testingNotes: source.testingNotes,
        priority: source.priority,
        type: source.type,
        severity: source.severity,
        estimatedEffort: source.estimatedEffort,
        startDate: source.startDate,
        dueDate: source.dueDate,
        creatorId: actingUser.id,
        managerId: actingUser.id,
        tags: source.tags.length
          ? { create: source.tags.map((t) => ({ name: t.name })) }
          : undefined,
        // Keep the source's checklist wording (it may have been customised),
        // but start it fresh — progress in the source isn't progress here.
        // The *target* workspace decides whether there's a checklist at all,
        // so copying out of Developers into a workspace without Definition of
        // Done drops it rather than carrying the practice across.
        checklistItems: copyChecklist.length
          ? { create: copyChecklist.map((label, position) => ({ label, position })) }
          : undefined,
      },
      include: TASK_INCLUDE,
    });

    await this.prisma.taskActivity.createMany({
      data: [
        {
          taskId: copy.id,
          action: 'CREATED',
          userId: actingUser.id,
          note: `Copied from #${source.sequenceNumber} in ${source.workspace.name}`,
        },
        {
          taskId: source.id,
          action: 'COPIED',
          userId: actingUser.id,
          note: `Copied to ${target.name} as #${copy.sequenceNumber}`,
        },
      ],
    });

    return copy;
  }

  findAll(
    filters: {
      assigneeId?: string;
      managerId?: string;
      teamId?: string;
      projectId?: string;
      status?: TaskStatus;
      priority?: string;
      type?: TaskType;
      delegation?: string;
    },
    actingUser: { id: string; role: Role; workspaceId: string },
  ): Promise<Task[]> {
    // Sentinel used by the "unassigned / no team / no project" filters — a
    // real id is always a cuid, so it can never collide with this value.
    const NONE = 'none';

    const where: Prisma.TaskWhereInput = {
      ...taskVisibilityScope(actingUser),
      ...(filters.status && { status: filters.status }),
      ...(filters.priority && { priority: filters.priority as Priority }),
      ...(filters.type && { type: filters.type }),
    };

    // Project: a real id filters to it; the NONE sentinel finds tasks with no
    // project assigned.
    if (filters.projectId === NONE) {
      where.projectId = null;
    } else if (filters.projectId) {
      where.projectId = filters.projectId;
    }

    // Team filter matches the task's OWN team assignment (Task.teamId), not
    // the assignee's team memberships — a person can belong to several teams,
    // so membership-based matching leaked a task into every team its assignee
    // was in. NONE finds tasks with no team assigned.
    if (filters.teamId === NONE) {
      where.teamId = null;
    } else if (filters.teamId) {
      where.teamId = filters.teamId;
    }

    // Assignee: the NONE sentinel finds tasks with no assignees at all;
    // a real id narrows to that assignee.
    if (filters.assigneeId === NONE) {
      where.assignees = { none: {} };
    } else if (filters.assigneeId) {
      where.assignees = { some: { userId: filters.assigneeId } };
    }

    // Manager: who the task was handed to, as opposed to who is doing it.
    // NONE finds tasks nobody is accountable for.
    if (filters.managerId === NONE) {
      where.managerId = null;
    } else if (filters.managerId) {
      where.managerId = filters.managerId;
    }

    // Handed to a manager but not yet passed on to anyone — the state where a
    // task can sit unnoticed, because it looks assigned from the outside while
    // nobody is actually working on it.
    if (filters.delegation === 'awaiting') {
      where.managerId = where.managerId ?? { not: null };
      where.assignees = { none: {} };
    }

    return this.prisma.task.findMany({
      where,
      include: TASK_INCLUDE,
      orderBy: { updatedAt: 'desc' },
    });
  }

  /** Server-computed date-bucket views used by GET /tasks?view=. Not part of the shared ai-module contract. */
  findByView(
    view: TaskView,
    filters: { assigneeId?: string; projectId?: string; priority?: string },
    actingUser: { id: string; role: Role; workspaceId: string },
  ): Promise<Task[]> {
    const { startOfToday, startOfTomorrow } = getDayBoundaries();
    const upcomingEnd = new Date(startOfTomorrow);
    upcomingEnd.setDate(upcomingEnd.getDate() + 14);

    const baseWhere: Prisma.TaskWhereInput = {
      ...taskVisibilityScope(actingUser),
      ...(filters.assigneeId && {
        assignees: { some: { userId: filters.assigneeId } },
      }),
      ...(filters.projectId && { projectId: filters.projectId }),
      ...(filters.priority && { priority: filters.priority as Priority }),
      status: { not: TaskStatus.DONE },
    };

    if (view === 'today') {
      // Due today OR actively IN_PROGRESS regardless of due date — "today"
      // means what's relevant today, not just what's due today.
      return this.prisma.task.findMany({
        where: {
          ...baseWhere,
          OR: [
            { dueDate: { gte: startOfToday, lt: startOfTomorrow } },
            { status: TaskStatus.IN_PROGRESS },
          ],
        },
        include: TASK_INCLUDE,
        orderBy: { dueDate: 'asc' },
      });
    }

    const dueDate: Prisma.DateTimeFilter =
      view === 'overdue' ? { lt: startOfToday } : { gte: startOfTomorrow, lt: upcomingEnd };

    return this.prisma.task.findMany({
      where: { ...baseWhere, dueDate },
      include: TASK_INCLUDE,
      orderBy: { dueDate: 'asc' },
    });
  }

  async findById(id: string, workspaceId: string): Promise<Task> {
    const task = await this.prisma.task.findUnique({
      where: { id },
      include: TASK_DETAIL_INCLUDE,
    });
    // Not-found rather than forbidden for a task in another workspace — a
    // cross-workspace id shouldn't even be acknowledged to exist.
    if (!task || task.workspaceId !== workspaceId) {
      throw new NotFoundException('Task not found');
    }
    return task;
  }

  async update(
    id: string,
    dto: UpdateTaskDto,
    actingUser: { id: string; role: Role; workspaceId: string },
    source?: ActivitySource,
  ): Promise<Task> {
    const actingUserId = actingUser.id;
    const existing = await this.prisma.task.findUnique({
      where: { id },
      include: { assignees: true, tags: { select: { name: true } } },
    });
    if (!existing || existing.workspaceId !== actingUser.workspaceId) {
      throw new NotFoundException('Task not found');
    }
    const existingAssigneeIds = existing.assignees.map((a) => a.userId);

    // Editing at all is limited to the task's creator, an admin, a
    // TEAM_LEAD (the "Manager" role) acting on a task already inside their
    // visibility scope, or one of its current assignees — an assignee
    // needs to be able to update the work they own, but a bystander with
    // no relationship to the task does not get write access just because
    // they're logged in. A Manager's *full* edit rights (below) only kick
    // in for tasks already inside their visibility scope — see
    // taskVisibilityScope above: their own tasks (created or assigned),
    // plus tasks where they're the manager. Being TEAM_LEAD tier does not
    // by itself unlock every task org-wide.
    const isCreator = existing.creatorId === actingUserId;
    const isAssignee = existingAssigneeIds.includes(actingUserId);
    const isTaskManager = existing.managerId === actingUserId;
    const isManagerInScope =
      actingUser.role === Role.TEAM_LEAD && (isAssignee || isTaskManager);
    const isPrivileged = actingUser.role === Role.ADMIN || isCreator || isManagerInScope;
    if (!isPrivileged && !isAssignee) {
      throw new ForbiddenException(
        "Only this task's creator, an assignee, a manager, or an admin can edit it",
      );
    }

    // Reassigning, moving to another project, or changing the manager are
    // ownership-level decisions — same tier as dates below, so a plain
    // assignee can work the task but not redirect it to someone else.
    if (!isPrivileged) {
      if (
        dto.assigneeIds !== undefined &&
        !setsEqual(dedupeIds(dto.assigneeIds), existingAssigneeIds)
      ) {
        throw new ForbiddenException(
          "Only this task's creator, a manager, or an admin can reassign it",
        );
      }
      if (dto.projectId !== undefined && (dto.projectId ?? '') !== (existing.projectId ?? '')) {
        throw new ForbiddenException(
          "Only this task's creator, a manager, or an admin can move it to another project",
        );
      }
      if (dto.teamId !== undefined && (dto.teamId ?? '') !== (existing.teamId ?? '')) {
        throw new ForbiddenException(
          "Only this task's creator, a manager, or an admin can change its team assignment",
        );
      }
      if (dto.managerId !== undefined && dto.managerId !== (existing.managerId ?? '')) {
        throw new ForbiddenException(
          "Only this task's creator, a manager, or an admin can change its manager",
        );
      }
    }

    // A change request awaiting approval is locked: its status can't be moved
    // and it can't be assigned until an admin approves it. Other fields
    // (title, description, priority, dates, tags) stay editable.
    const isPendingChangeRequest =
      existing.isChangeRequest &&
      existing.approvalStatus === ChangeApproval.PENDING;
    if (isPendingChangeRequest) {
      const statusChanging =
        dto.status !== undefined && dto.status !== existing.status;
      const assigneeChanging =
        dto.assigneeIds !== undefined &&
        !setsEqual(dedupeIds(dto.assigneeIds), existingAssigneeIds);
      if (statusChanging || assigneeChanging) {
        throw new ForbiddenException(
          'This change request needs admin approval before it can be assigned or moved',
        );
      }
    }

    // Dates are an ownership-level field too — same tier as reassigning,
    // so a plain assignee who didn't create the task can still edit other
    // fields but not move the schedule. Compare by value, not just
    // presence: the edit form always resubmits the current dates alongside
    // whatever field was actually changed, so a presence check alone would
    // 403 an unrelated edit (e.g. changing type) just because the
    // unchanged dates were included in the payload.
    if (!isPrivileged) {
      const startChanged =
        dto.startDate !== undefined &&
        new Date(dto.startDate).getTime() !== (existing.startDate?.getTime() ?? NaN);
      const dueChanged =
        dto.dueDate !== undefined &&
        new Date(dto.dueDate).getTime() !== (existing.dueDate?.getTime() ?? NaN);
      if (startChanged || dueChanged) {
        throw new ForbiddenException(
          "Only this task's creator, a manager, or an admin can change its start/due dates",
        );
      }
    }

    // Intern-readiness gate, checked only against what this edit changes:
    // "assign an intern to an under-specified task" (newly added assignees)
    // and "strip the acceptance criteria off a task an intern already has".
    // Checking the whole resulting state instead would lock every unrelated
    // edit on a task that was handed to an intern before this gate existed.
    const effectiveAssigneeIds =
      dto.assigneeIds !== undefined ? dedupeIds(dto.assigneeIds) : existingAssigneeIds;
    const effectiveAcceptanceCriteria =
      dto.acceptanceCriteria !== undefined
        ? dto.acceptanceCriteria
        : existing.acceptanceCriteria;
    const acceptanceCriteriaChanged =
      dto.acceptanceCriteria !== undefined &&
      dto.acceptanceCriteria !== (existing.acceptanceCriteria ?? '');
    const newlyAddedAssigneeIds = effectiveAssigneeIds.filter(
      (uid) => !existingAssigneeIds.includes(uid),
    );
    await this.enforceInternReadiness(
      acceptanceCriteriaChanged ? effectiveAssigneeIds : newlyAddedAssigneeIds,
      effectiveAcceptanceCriteria,
    );

    const activitySource = source ?? ActivitySource.USER;
    const activities: Array<{
      field: string;
      oldValue: string | null;
      newValue: string | null;
      note?: string | null;
    }> = [];
    const data: Prisma.TaskUpdateInput = {};

    if (dto.title !== undefined && dto.title !== existing.title) {
      activities.push({
        field: 'title',
        oldValue: existing.title,
        newValue: dto.title,
      });
      data.title = dto.title;
    }

    if (dto.description !== undefined && dto.description !== (existing.description ?? '')) {
      activities.push({
        field: 'description',
        oldValue: existing.description,
        newValue: dto.description,
      });
      data.description = dto.description;
    }

    // Structured task-spec fields — same change-tracked pattern as
    // description. Each is optional free text; only logged when it actually
    // changes so an unrelated edit doesn't spam the activity feed.
    const specFields = [
      'background',
      'acceptanceCriteria',
      'dependencies',
      'testingNotes',
      'pullRequestUrl',
    ] as const;
    for (const field of specFields) {
      const incoming = dto[field];
      if (incoming !== undefined && incoming !== (existing[field] ?? '')) {
        activities.push({
          field,
          oldValue: existing[field],
          newValue: incoming || null,
        });
        (data as Record<string, unknown>)[field] = incoming || null;
      }
    }

    if (dto.projectId !== undefined && (dto.projectId ?? '') !== (existing.projectId ?? '')) {
      activities.push({
        field: 'projectId',
        oldValue: existing.projectId,
        newValue: dto.projectId || null,
      });
      data.project = dto.projectId
        ? { connect: { id: dto.projectId } }
        : { disconnect: true };
    }

    if (dto.teamId !== undefined && (dto.teamId ?? '') !== (existing.teamId ?? '')) {
      activities.push({
        field: 'teamId',
        oldValue: existing.teamId,
        newValue: dto.teamId || null,
      });
      data.team = dto.teamId ? { connect: { id: dto.teamId } } : { disconnect: true };
    }

    let addedAssigneeIds: string[] = [];
    if (dto.assigneeIds !== undefined) {
      const newAssigneeIds = dedupeIds(dto.assigneeIds);
      if (!setsEqual(newAssigneeIds, existingAssigneeIds)) {
        const added = newAssigneeIds.filter(
          (uid) => !existingAssigneeIds.includes(uid),
        );
        const removed = existingAssigneeIds.filter(
          (uid) => !newAssigneeIds.includes(uid),
        );
        activities.push({
          field: 'assignees',
          oldValue: existingAssigneeIds.join(',') || null,
          newValue: newAssigneeIds.join(',') || null,
        });
        data.assignees = {
          ...(removed.length && { deleteMany: { userId: { in: removed } } }),
          ...(added.length && { create: added.map((userId) => ({ userId })) }),
        };
        addedAssigneeIds = added;
      }
    }

    let reassignedManagerTo: string | null = null;
    if (
      dto.managerId !== undefined &&
      dto.managerId !== (existing.managerId ?? undefined)
    ) {
      activities.push({
        field: 'managerId',
        oldValue: existing.managerId,
        newValue: dto.managerId || null,
      });
      data.manager = dto.managerId
        ? { connect: { id: dto.managerId } }
        : { disconnect: true };
      reassignedManagerTo = dto.managerId || null;
    }

    if (dto.priority !== undefined && dto.priority !== existing.priority) {
      activities.push({
        field: 'priority',
        oldValue: existing.priority,
        newValue: dto.priority,
      });
      data.priority = dto.priority;
    }

    if (dto.type !== undefined && dto.type !== existing.type) {
      activities.push({
        field: 'type',
        oldValue: existing.type,
        newValue: dto.type,
      });
      data.type = dto.type;
    }

    if (dto.severity !== undefined && dto.severity !== existing.severity) {
      activities.push({
        field: 'severity',
        oldValue: existing.severity,
        newValue: dto.severity,
      });
      data.severity = dto.severity;
    }

    if (dto.startDate !== undefined) {
      const newStartDate = dto.startDate ? new Date(dto.startDate) : null;
      const oldTime = existing.startDate ? existing.startDate.getTime() : null;
      const newTime = newStartDate ? newStartDate.getTime() : null;
      if (oldTime !== newTime) {
        activities.push({
          field: 'startDate',
          oldValue: existing.startDate ? existing.startDate.toISOString() : null,
          newValue: newStartDate ? newStartDate.toISOString() : null,
        });
        data.startDate = newStartDate;
      }
    }

    if (dto.dueDate !== undefined) {
      const newDueDate = dto.dueDate ? new Date(dto.dueDate) : null;
      const oldTime = existing.dueDate ? existing.dueDate.getTime() : null;
      const newTime = newDueDate ? newDueDate.getTime() : null;
      if (oldTime !== newTime) {
        activities.push({
          field: 'dueDate',
          oldValue: existing.dueDate ? existing.dueDate.toISOString() : null,
          newValue: newDueDate ? newDueDate.toISOString() : null,
        });
        data.dueDate = newDueDate;
      }
    }

    if (dto.estimatedEffort !== undefined && dto.estimatedEffort !== existing.estimatedEffort) {
      activities.push({
        field: 'estimatedEffort',
        oldValue: existing.estimatedEffort != null ? String(existing.estimatedEffort) : null,
        newValue: dto.estimatedEffort != null ? String(dto.estimatedEffort) : null,
      });
      data.estimatedEffort = dto.estimatedEffort;
    }

    let statusChangedTo: TaskStatus | null = null;
    let blockedReasonForNotification: string | null | undefined;
    if (dto.status !== undefined && dto.status !== existing.status) {
      // A reason is required for every status change, from anyone including
      // an admin. Moving TO blocked already has its own reason field —
      // that satisfies this rather than asking for a second box.
      const statusChangeNote =
        dto.status === TaskStatus.BLOCKED ? dto.blockedReason : dto.statusChangeReason;
      if (!statusChangeNote || !statusChangeNote.trim()) {
        throw new BadRequestException('A reason is required when changing status');
      }

      // Definition-of-Done gate: a task can't be marked DONE while any of its
      // checklist items are still unchecked. Tasks created before the
      // checklist existed have no items, so this is a no-op for them.
      if (dto.status === TaskStatus.DONE) {
        await this.enforceDefinitionOfDone(id);
      }

      activities.push({
        field: 'status',
        oldValue: existing.status,
        newValue: dto.status,
        note: statusChangeNote,
      });
      data.status = dto.status;
      statusChangedTo = dto.status;
      if (dto.status === TaskStatus.BLOCKED) {
        blockedReasonForNotification = dto.blockedReason ?? existing.blockedReason;
        data.blockedReason = blockedReasonForNotification;
        data.blockerCategory = dto.blockerCategory ?? existing.blockerCategory;
        data.blockedAt = new Date();
      } else {
        // Leaving BLOCKED clears the blocker context so it doesn't linger.
        data.blockedReason = null;
        data.blockerCategory = null;
        data.blockedAt = null;
      }
    } else if (existing.status === TaskStatus.BLOCKED) {
      // Still blocked, just refining the reason/category without a status move.
      if (dto.blockedReason !== undefined) {
        data.blockedReason = dto.blockedReason;
      }
      if (dto.blockerCategory !== undefined) {
        data.blockerCategory = dto.blockerCategory;
      }
    }

    if (dto.tags !== undefined) {
      const tagNames = dedupeTagNames(dto.tags);
      const existingTagNames = existing.tags.map((t) => t.name);
      if (!setsEqual(tagNames, existingTagNames)) {
        activities.push({
          field: 'tags',
          oldValue: existingTagNames.join(',') || null,
          newValue: tagNames.join(',') || null,
        });
        data.tags = {
          deleteMany: {},
          create: tagNames.map((name) => ({ name })),
        };
      }
    }

    const task = await this.prisma.task.update({
      where: { id },
      data,
      include: TASK_INCLUDE,
    });

    if (activities.length > 0) {
      await this.prisma.taskActivity.createMany({
        data: activities.map((a) => ({
          taskId: id,
          action: 'UPDATED',
          field: a.field,
          oldValue: a.oldValue,
          newValue: a.newValue,
          note: a.note ?? null,
          source: activitySource,
          userId: actingUserId,
        })),
      });
    }

    for (const assigneeId of addedAssigneeIds) {
      if (assigneeId === actingUserId) continue;
      await this.notificationsService.create(
        assigneeId,
        NotificationType.TASK_ASSIGNED,
        `You were assigned "${task.title}"`,
        id,
      );
    }

    // Close the loop back to whoever handed this task over. Without this, the
    // person who assigned a task to a lead has no idea whether the lead picked
    // it up, passed it to someone else, or hasn't looked at it — they'd have to
    // go back and check the task themselves. Skipped when they're already being
    // told as an assignee, so nobody gets the same news twice.
    if (
      addedAssigneeIds.length &&
      existing.creatorId &&
      existing.creatorId !== actingUserId &&
      !addedAssigneeIds.includes(existing.creatorId)
    ) {
      const [actor, added] = await Promise.all([
        this.prisma.user.findUnique({
          where: { id: actingUserId },
          select: { name: true },
        }),
        this.prisma.user.findMany({
          where: { id: { in: addedAssigneeIds } },
          select: { name: true },
        }),
      ]);
      const actorName = actor?.name ?? 'Someone';
      const pickedUpThemselves =
        addedAssigneeIds.length === 1 && addedAssigneeIds[0] === actingUserId;
      await this.notificationsService.create(
        existing.creatorId,
        NotificationType.TASK_ASSIGNED,
        pickedUpThemselves
          ? `${actorName} picked up "${task.title}"`
          : `${actorName} assigned "${task.title}" to ${added.map((u) => u.name).join(', ')}`,
        id,
      );
    }

    if (reassignedManagerTo && reassignedManagerTo !== actingUserId) {
      await this.notificationsService.create(
        reassignedManagerTo,
        NotificationType.TASK_ASSIGNED,
        `You were made manager of "${task.title}"`,
        id,
      );
    }

    const taskAssigneeIds = task.assignees.map((a) => a.userId);
    if (statusChangedTo === TaskStatus.BLOCKED) {
      const message = `"${task.title}" was marked blocked${blockedReasonForNotification ? ` — ${blockedReasonForNotification}` : ''}`;
      const recipients = new Set(
        [...taskAssigneeIds, existing.creatorId].filter(Boolean) as string[],
      );
      recipients.delete(actingUserId);
      for (const userId of recipients) {
        await this.notificationsService.create(
          userId,
          NotificationType.BLOCKER_RAISED,
          message,
          id,
        );
      }
    } else if (statusChangedTo) {
      for (const assigneeId of taskAssigneeIds) {
        if (assigneeId === actingUserId) continue;
        await this.notificationsService.create(
          assigneeId,
          NotificationType.STATUS_CHANGED,
          `Status changed to ${statusChangedTo} on "${task.title}"`,
          id,
        );
      }
    }

    return task;
  }

  /** Approve a change request, unlocking it into the normal task flow (TODO). Admin only. */
  async approve(id: string, actingUserId: string): Promise<Task> {
    const existing = await this.prisma.task.findUnique({ where: { id } });
    if (!existing) {
      throw new NotFoundException('Task not found');
    }
    if (!existing.isChangeRequest) {
      throw new BadRequestException('Only change requests can be approved');
    }
    if (existing.approvalStatus === ChangeApproval.APPROVED) {
      throw new BadRequestException('This change request is already approved');
    }

    const task = await this.prisma.task.update({
      where: { id },
      data: { approvalStatus: ChangeApproval.APPROVED, status: TaskStatus.TODO },
      include: TASK_INCLUDE,
    });

    await this.prisma.taskActivity.create({
      data: {
        taskId: id,
        action: 'APPROVED',
        source: ActivitySource.USER,
        userId: actingUserId,
      },
    });

    return task;
  }

  /** Reject a change request (it stays in Application Changes, marked rejected). Admin only. */
  async reject(id: string, actingUserId: string): Promise<Task> {
    const existing = await this.prisma.task.findUnique({ where: { id } });
    if (!existing) {
      throw new NotFoundException('Task not found');
    }
    if (!existing.isChangeRequest) {
      throw new BadRequestException('Only change requests can be rejected');
    }

    const task = await this.prisma.task.update({
      where: { id },
      data: { approvalStatus: ChangeApproval.REJECTED },
      include: TASK_INCLUDE,
    });

    await this.prisma.taskActivity.create({
      data: {
        taskId: id,
        action: 'REJECTED',
        source: ActivitySource.USER,
        userId: actingUserId,
      },
    });

    return task;
  }

  /**
   * Manual trigger for the same assignee-facing NUDGE the cron sends
   * automatically — used from the decision queue's "Nudge again" action.
   * A deliberate manual nudge always sends (no dedup window), unlike the
   * cron's episode-based dedup.
   */
  async nudge(id: string) {
    const task = await this.prisma.task.findUnique({
      where: { id },
      select: {
        id: true,
        title: true,
        assignees: { select: { userId: true } },
      },
    });
    if (!task) {
      throw new NotFoundException('Task not found');
    }
    if (task.assignees.length === 0) {
      throw new BadRequestException('This task has no assignee to nudge');
    }

    return Promise.all(
      task.assignees.map((a) =>
        this.notificationsService.create(
          a.userId,
          NotificationType.NUDGE,
          `Any update on "${task.title}"?`,
          task.id,
        ),
      ),
    );
  }

  /**
   * Heuristic MVP dedup: match non-DONE tasks (optionally for the same assignee) whose title
   * shares any "significant" word (length > 3) with the candidate title, case-insensitively.
   */
  findDuplicateCandidates(
    title: string,
    workspaceId: string,
    assigneeId?: string | null,
  ): Promise<Task[]> {
    const words = Array.from(
      new Set(
        title
          .split(/\s+/)
          .map((w) => w.trim().toLowerCase())
          .filter((w) => w.length > 3),
      ),
    );

    if (words.length === 0) {
      return Promise.resolve([]);
    }

    return this.prisma.task.findMany({
      where: {
        workspaceId,
        status: { not: TaskStatus.DONE },
        ...(assigneeId && { assignees: { some: { userId: assigneeId } } }),
        OR: words.map((w) => ({ title: { contains: w, mode: 'insensitive' } })),
      },
      take: 5,
    });
  }

  /**
   * "Have we seen a bug like this before" — deliberately unlike
   * findDuplicateCandidates: searches ALL bug tasks regardless of status
   * (a DONE bug is exactly the useful historical precedent) and matches
   * against both title and description, since bug reports often carry the
   * distinguishing detail (error text, stack frame) in the body, not the
   * title. Same word-overlap heuristic otherwise.
   */
  findSimilarBugs(title: string, workspaceId: string, description?: string) {
    const words = Array.from(
      new Set(
        `${title} ${description ?? ''}`
          .split(/\s+/)
          .map((w) => w.trim().toLowerCase())
          .filter((w) => w.length > 3),
      ),
    );

    if (words.length === 0) {
      return Promise.resolve([]);
    }

    return this.prisma.task.findMany({
      where: {
        workspaceId,
        type: TaskType.BUG,
        OR: words.flatMap((w) => [
          { title: { contains: w, mode: 'insensitive' as const } },
          { description: { contains: w, mode: 'insensitive' as const } },
        ]),
      },
      select: { id: true, title: true, status: true, severity: true, updatedAt: true },
      orderBy: { updatedAt: 'desc' },
      take: 5,
    });
  }

  /**
   * Only the task's creator or an ADMIN can delete it — an assignee who
   * didn't create the task (e.g. a member assigned work by an admin) can
   * still edit/update it via `update()`, just not remove it outright.
   */
  async remove(
    id: string,
    actingUser: { id: string; role: Role; workspaceId: string },
  ): Promise<void> {
    const existing = await this.prisma.task.findUnique({ where: { id } });
    if (!existing || existing.workspaceId !== actingUser.workspaceId) {
      throw new NotFoundException('Task not found');
    }
    if (actingUser.role !== Role.ADMIN && existing.creatorId !== actingUser.id) {
      throw new ForbiddenException('Only the task creator or an admin can delete this task');
    }
    await this.prisma.task.delete({ where: { id } });
  }

  async addComment(taskId: string, userId: string, content: string) {
    const task = await this.prisma.task.findUnique({
      where: { id: taskId },
      select: {
        title: true,
        workspaceId: true,
        assignees: { select: { userId: true } },
      },
    });
    if (!task) {
      throw new NotFoundException('Task not found');
    }
    const assigneeIds = task.assignees.map((a) => a.userId);

    const comment = await this.prisma.taskComment.create({
      data: { taskId, userId, content },
      include: { user: { select: PUBLIC_USER_SELECT } },
    });

    await this.prisma.taskActivity.create({
      data: {
        taskId,
        action: 'COMMENTED',
        source: ActivitySource.USER,
        userId,
      },
    });

    for (const assigneeId of assigneeIds) {
      if (assigneeId === userId) continue;
      await this.notificationsService.create(
        assigneeId,
        NotificationType.COMMENT_ADDED,
        `New comment on "${task.title}"`,
        taskId,
      );
    }

    await this.notifyMentions(content, task.title, taskId, userId, assigneeIds, task.workspaceId);

    return comment;
  }

  /**
   * Parses "@word" tokens out of a comment and resolves each against the
   * user roster (exact full-name match, else first-name match, both
   * case-insensitive) — a plain-text convention, no mention picker UI.
   * Skips the commenter themselves and whoever already got a
   * COMMENT_ADDED notification as an assignee, so a mentioned assignee
   * doesn't get double-notified for the same comment.
   */
  private async notifyMentions(
    content: string,
    taskTitle: string,
    taskId: string,
    authorId: string,
    alreadyNotifiedUserIds: string[],
    workspaceId: string,
  ) {
    const tokens = Array.from(content.matchAll(/@(\w+)/g)).map((m) => m[1].toLowerCase());
    if (tokens.length === 0) return;

    const users = await this.usersService.findAll(workspaceId);
    const mentioned = new Set<string>();
    for (const token of tokens) {
      const match = users.find((u) => {
        const name = u.name.trim().toLowerCase();
        const firstName = name.split(/\s+/)[0];
        return name === token || firstName === token;
      });
      if (
        match &&
        match.id !== authorId &&
        !alreadyNotifiedUserIds.includes(match.id)
      ) {
        mentioned.add(match.id);
      }
    }

    for (const userId of mentioned) {
      await this.notificationsService.create(
        userId,
        NotificationType.MENTIONED,
        `You were mentioned in a comment on "${taskTitle}"`,
        taskId,
      );
    }
  }

  async listActivities(taskId: string) {
    await this.ensureExists(taskId);
    return this.prisma.taskActivity.findMany({
      where: { taskId },
      include: { user: { select: PUBLIC_USER_SELECT } },
      orderBy: { createdAt: 'desc' },
    });
  }

  /** Cross-task feed of every status change, most recent first — capped, not paginated. */
  listStatusChanges() {
    return this.prisma.taskActivity.findMany({
      where: { field: 'status' },
      include: {
        user: { select: PUBLIC_USER_SELECT },
        task: { select: { id: true, sequenceNumber: true, title: true } },
      },
      orderBy: { createdAt: 'desc' },
      take: 100,
    });
  }

  async addTag(taskId: string, name: string) {
    await this.ensureExists(taskId);
    const trimmed = name.trim();
    if (!trimmed) {
      throw new BadRequestException('Tag name is required');
    }

    const existing = await this.prisma.taskTag.findFirst({
      where: { taskId, name: { equals: trimmed, mode: 'insensitive' } },
    });
    if (existing) {
      return existing;
    }

    return this.prisma.taskTag.create({ data: { taskId, name: trimmed } });
  }

  async removeTag(taskId: string, tagId: string): Promise<void> {
    const tag = await this.prisma.taskTag.findUnique({ where: { id: tagId } });
    if (!tag || tag.taskId !== taskId) {
      throw new NotFoundException('Tag not found');
    }
    await this.prisma.taskTag.delete({ where: { id: tagId } });
  }

  /** Add a custom Definition-of-Done checklist item to the end of the list. */
  async addChecklistItem(taskId: string, label: string) {
    await this.ensureExists(taskId);
    const trimmed = label.trim();
    if (!trimmed) {
      throw new BadRequestException('Checklist item label is required');
    }
    const last = await this.prisma.taskChecklistItem.findFirst({
      where: { taskId },
      orderBy: { position: 'desc' },
      select: { position: true },
    });
    return this.prisma.taskChecklistItem.create({
      data: { taskId, label: trimmed, position: (last?.position ?? -1) + 1 },
    });
  }

  /** Toggle done state and/or rename a checklist item. */
  async updateChecklistItem(
    taskId: string,
    itemId: string,
    changes: { isDone?: boolean; label?: string },
  ) {
    const item = await this.prisma.taskChecklistItem.findUnique({ where: { id: itemId } });
    if (!item || item.taskId !== taskId) {
      throw new NotFoundException('Checklist item not found');
    }
    const data: Prisma.TaskChecklistItemUpdateInput = {};
    if (changes.isDone !== undefined) data.isDone = changes.isDone;
    if (changes.label !== undefined) {
      const trimmed = changes.label.trim();
      if (!trimmed) {
        throw new BadRequestException('Checklist item label is required');
      }
      data.label = trimmed;
    }
    return this.prisma.taskChecklistItem.update({ where: { id: itemId }, data });
  }

  async removeChecklistItem(taskId: string, itemId: string): Promise<void> {
    const item = await this.prisma.taskChecklistItem.findUnique({ where: { id: itemId } });
    if (!item || item.taskId !== taskId) {
      throw new NotFoundException('Checklist item not found');
    }
    await this.prisma.taskChecklistItem.delete({ where: { id: itemId } });
  }

  private async ensureExists(taskId: string): Promise<void> {
    const task = await this.prisma.task.findUnique({
      where: { id: taskId },
      select: { id: true },
    });
    if (!task) {
      throw new NotFoundException('Task not found');
    }
  }
}
