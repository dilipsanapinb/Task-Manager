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
} satisfies Prisma.TaskInclude;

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
function taskVisibilityScope(actingUser: { id: string; role: Role }): Prisma.TaskWhereInput {
  const teamTasks: Prisma.TaskWhereInput = {
    team: { members: { some: { userId: actingUser.id } } },
  };
  if (actingUser.role === Role.ADMIN) {
    return {};
  }
  const ownTasks: Prisma.TaskWhereInput[] = [
    { creatorId: actingUser.id },
    { assignees: { some: { userId: actingUser.id } } },
    teamTasks,
  ];
  if (actingUser.role === Role.TEAM_LEAD) {
    return { OR: [{ managerId: actingUser.id }, ...ownTasks] };
  }
  return { OR: ownTasks };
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

  async create(
    dto: CreateTaskDto,
    actingUser: { id: string; role: Role },
    opts?: { source?: ActivitySource; aiConfidence?: number },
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

    const task = await this.prisma.task.create({
      data: {
        title: dto.title,
        description: dto.description,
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
        type: isChangeRequest ? TaskType.CHANGE : dto.type ?? TaskType.TASK,
        severity: dto.severity,
        startDate: dto.startDate ? new Date(dto.startDate) : undefined,
        dueDate: dto.dueDate ? new Date(dto.dueDate) : undefined,
        estimatedEffort: dto.estimatedEffort,
        creatorId,
        aiGenerated: isAiGenerated,
        aiConfidence: isAiGenerated ? opts?.aiConfidence : undefined,
        isChangeRequest,
        approvalStatus: isChangeRequest ? ChangeApproval.PENDING : undefined,
        tags: tagNames.length
          ? { create: tagNames.map((name) => ({ name })) }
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

  findAll(
    filters: {
      assigneeId?: string;
      teamId?: string;
      projectId?: string;
      status?: TaskStatus;
      priority?: string;
      type?: TaskType;
    },
    actingUser: { id: string; role: Role },
  ): Promise<Task[]> {
    const where: Prisma.TaskWhereInput = {
      ...taskVisibilityScope(actingUser),
      ...(filters.projectId && { projectId: filters.projectId }),
      ...(filters.status && { status: filters.status }),
      ...(filters.priority && { priority: filters.priority as Priority }),
      ...(filters.type && { type: filters.type }),
    };
    // Both conditions must land in the SAME `assignees.some` clause — two
    // separate `assignees:` object-spread keys would collide and the second
    // would silently overwrite the first.
    if (filters.assigneeId || filters.teamId) {
      where.assignees = {
        some: {
          ...(filters.assigneeId && { userId: filters.assigneeId }),
          ...(filters.teamId && {
            user: { teamMemberships: { some: { teamId: filters.teamId } } },
          }),
        },
      };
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
    actingUser: { id: string; role: Role },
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

  async findById(id: string): Promise<Task> {
    const task = await this.prisma.task.findUnique({
      where: { id },
      include: TASK_DETAIL_INCLUDE,
    });
    if (!task) {
      throw new NotFoundException('Task not found');
    }
    return task;
  }

  async update(
    id: string,
    dto: UpdateTaskDto,
    actingUser: { id: string; role: Role },
    source?: ActivitySource,
  ): Promise<Task> {
    const actingUserId = actingUser.id;
    const existing = await this.prisma.task.findUnique({
      where: { id },
      include: { assignees: true, tags: { select: { name: true } } },
    });
    if (!existing) {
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
      if (dto.projectId !== undefined && dto.projectId !== (existing.projectId ?? '')) {
        throw new ForbiddenException(
          "Only this task's creator, a manager, or an admin can move it to another project",
        );
      }
      if (dto.teamId !== undefined && dto.teamId !== (existing.teamId ?? '')) {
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

    if (dto.projectId !== undefined && dto.projectId !== (existing.projectId ?? '')) {
      activities.push({
        field: 'projectId',
        oldValue: existing.projectId,
        newValue: dto.projectId || null,
      });
      data.project = dto.projectId
        ? { connect: { id: dto.projectId } }
        : { disconnect: true };
    }

    if (dto.teamId !== undefined && dto.teamId !== (existing.teamId ?? '')) {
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
        data.blockedAt = new Date();
      } else {
        data.blockedReason = null;
        data.blockedAt = null;
      }
    } else if (
      dto.blockedReason !== undefined &&
      existing.status === TaskStatus.BLOCKED
    ) {
      data.blockedReason = dto.blockedReason;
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
  findSimilarBugs(title: string, description?: string) {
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
  async remove(id: string, actingUser: { id: string; role: Role }): Promise<void> {
    const existing = await this.prisma.task.findUnique({ where: { id } });
    if (!existing) {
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

    await this.notifyMentions(content, task.title, taskId, userId, assigneeIds);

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
  ) {
    const tokens = Array.from(content.matchAll(/@(\w+)/g)).map((m) => m[1].toLowerCase());
    if (tokens.length === 0) return;

    const users = await this.usersService.findAll();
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
