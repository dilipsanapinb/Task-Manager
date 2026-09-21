import { Injectable } from '@nestjs/common';
import { BugSeverity, Priority, Role, SeniorityLevel, TaskStatus, TaskType } from '@prisma/client';
import { PrismaService } from '../prisma/prisma.service';
import { UsersService } from '../users/users.service';
import { getWeekStart } from '../common/date-utils';

// Weighting for the admin workload score: higher priority and overdue tasks weigh a member down more.
const PRIORITY_WEIGHT: Record<Priority, number> = {
  LOW: 1,
  MEDIUM: 2,
  HIGH: 3,
  CRITICAL: 5,
};
const OVERDUE_PENALTY = 2;
const TYPE_ORDER: TaskType[] = [
  TaskType.TASK,
  TaskType.FEATURE,
  TaskType.BUG,
  TaskType.CHANGE,
  TaskType.RESEARCH,
];
// The same task list is proportionally harder for someone less experienced —
// scales the per-member score up for non-senior staff so workload
// comparisons (admin table, assign-time suggestions, rebalance) account for
// that, not just raw task count/priority.
const SENIORITY_WORKLOAD_MULTIPLIER: Record<SeniorityLevel, number> = {
  SENIOR: 1,
  JUNIOR: 1.15,
  INTERN: 1.3,
};

const DASHBOARD_TASK_INCLUDE = {
  project: { select: { id: true, name: true } },
  tags: true,
  assignees: {
    include: {
      user: {
        select: { id: true, email: true, name: true, role: true, isActive: true },
      },
    },
  },
  creator: {
    select: { id: true, email: true, name: true, role: true, isActive: true },
  },
} as const;

function getDayBoundaries() {
  const startOfToday = new Date();
  startOfToday.setHours(0, 0, 0, 0);
  const startOfTomorrow = new Date(startOfToday);
  startOfTomorrow.setDate(startOfTomorrow.getDate() + 1);
  return { startOfToday, startOfTomorrow };
}

export type AdminOverviewRange =
  | 'TODAY'
  | 'TOMORROW'
  | 'THIS_WEEK'
  | 'NEXT_FORTNIGHT'
  | 'UPCOMING_MONTH';

const RANGE_DAYS: Record<AdminOverviewRange, { startOffset: number; endOffset: number }> = {
  // Each later range is a wider "zoom out" window starting from today, not a
  // disjoint bucket — e.g. NEXT_FORTNIGHT includes what THIS_WEEK includes.
  TODAY: { startOffset: 0, endOffset: 1 },
  TOMORROW: { startOffset: 1, endOffset: 2 },
  THIS_WEEK: { startOffset: 0, endOffset: 7 },
  NEXT_FORTNIGHT: { startOffset: 0, endOffset: 14 },
  UPCOMING_MONTH: { startOffset: 0, endOffset: 30 },
};

function getRangeBoundaries(range: AdminOverviewRange) {
  const { startOfToday } = getDayBoundaries();
  const { startOffset, endOffset } = RANGE_DAYS[range];
  const from = new Date(startOfToday);
  from.setDate(from.getDate() + startOffset);
  const to = new Date(startOfToday);
  to.setDate(to.getDate() + endOffset);
  return { from, to };
}

@Injectable()
export class DashboardService {
  constructor(
    private prisma: PrismaService,
    private usersService: UsersService,
  ) {}

  async getMyDashboard(userId: string, workspaceId: string) {
    const { startOfToday, startOfTomorrow } = getDayBoundaries();
    const startOfWeek = getWeekStart(new Date());

    const [today, upcoming, overdue, inProgress, blocked, completedThisWeek] =
      await Promise.all([
        this.prisma.task.findMany({
          // "Today" = due today OR actively being worked on today, not just
          // due-today — a task with no due date that's IN_PROGRESS still
          // belongs in today's view.
          where: {
            workspaceId,
            assignees: { some: { userId } },
            status: { not: TaskStatus.DONE },
            OR: [
              { dueDate: { gte: startOfToday, lt: startOfTomorrow } },
              { startDate: { gte: startOfToday, lt: startOfTomorrow } },
              { status: TaskStatus.IN_PROGRESS },
            ],
          },
          include: DASHBOARD_TASK_INCLUDE,
          orderBy: { dueDate: 'asc' },
        }),
        this.prisma.task.findMany({
          where: {
            workspaceId,
            assignees: { some: { userId } },
            status: { not: TaskStatus.DONE },
            dueDate: { gte: startOfTomorrow },
          },
          include: DASHBOARD_TASK_INCLUDE,
          orderBy: { dueDate: 'asc' },
          take: 20,
        }),
        this.prisma.task.findMany({
          where: {
            workspaceId,
            assignees: { some: { userId } },
            status: { not: TaskStatus.DONE },
            dueDate: { lt: startOfToday },
          },
          include: DASHBOARD_TASK_INCLUDE,
          orderBy: { dueDate: 'asc' },
        }),
        this.prisma.task.findMany({
          where: { workspaceId, assignees: { some: { userId } }, status: TaskStatus.IN_PROGRESS },
          include: DASHBOARD_TASK_INCLUDE,
          orderBy: { updatedAt: 'desc' },
        }),
        this.prisma.task.findMany({
          where: { workspaceId, assignees: { some: { userId } }, status: TaskStatus.BLOCKED },
          include: DASHBOARD_TASK_INCLUDE,
          orderBy: { updatedAt: 'desc' },
        }),
        this.prisma.task.count({
          where: {
            workspaceId,
            assignees: { some: { userId } },
            status: TaskStatus.DONE,
            updatedAt: { gte: startOfWeek },
          },
        }),
      ]);

    return { today, upcoming, overdue, inProgress, blocked, completedThisWeek };
  }

  /**
   * The personal dashboard's date filter — my non-DONE tasks due in the given
   * window (Today / Tomorrow / This week / This month). TODAY also pulls in
   * actively IN_PROGRESS tasks regardless of due date, mirroring the "Today"
   * section semantics.
   */
  async getMyTasksByRange(userId: string, workspaceId: string, range: AdminOverviewRange) {
    const { from, to } = getRangeBoundaries(range);
    const dueDateInRange = { dueDate: { gte: from, lt: to } };
    const startDateInRange = { startDate: { gte: from, lt: to } };
    const rangeCondition =
      range === 'TODAY'
        ? [dueDateInRange, startDateInRange, { status: TaskStatus.IN_PROGRESS }]
        : [dueDateInRange, startDateInRange];

    const tasks = await this.prisma.task.findMany({
      where: {
        workspaceId,
        assignees: { some: { userId } },
        status: { not: TaskStatus.DONE },
        OR: rangeCondition,
      },
      include: DASHBOARD_TASK_INCLUDE,
      orderBy: { dueDate: 'asc' },
    });

    return { range, tasks };
  }

  /**
   * Shared by getAdminDashboard (per-member snapshot) and suggestAssignee
   * (assign-time ranking) so the workload-score formula lives in exactly
   * one place.
   */
  private async computeMemberWorkloads(actingUser: { id: string; role: Role; workspaceId: string }) {
    const members = await this.usersService.findVisibleForManager(actingUser);
    const memberIds = members.map((m) => m.id);

    const tasks = memberIds.length
      ? await this.prisma.task.findMany({
          where: {
            workspaceId: actingUser.workspaceId,
            assignees: { some: { userId: { in: memberIds } } },
          },
          select: {
            assignees: { select: { userId: true } },
            status: true,
            priority: true,
            dueDate: true,
            type: true,
          },
        })
      : [];

    const now = new Date();
    const tasksByUser = new Map<string, typeof tasks>();
    for (const id of memberIds) tasksByUser.set(id, []);
    // A task with several assignees is real, whole work for each of
    // them — it counts fully against every one of their buckets, not
    // divided across the group.
    for (const task of tasks) {
      for (const { userId } of task.assignees) {
        tasksByUser.get(userId)?.push(task);
      }
    }

    const memberStats = members.map((user) => {
      const userTasks = tasksByUser.get(user.id) ?? [];
      let activeCount = 0;
      let completedCount = 0;
      let blockedCount = 0;
      let overdueCount = 0;
      // Workload score: sum of priorityWeight (LOW=1, MEDIUM=2, HIGH=3, CRITICAL=5) across the
      // member's active (non-DONE) tasks, plus +2 for each of those tasks that is also overdue.
      let workloadScore = 0;

      for (const task of userTasks) {
        const isOverdue =
          task.status !== TaskStatus.DONE &&
          task.dueDate !== null &&
          task.dueDate < now;

        if (task.status === TaskStatus.DONE) {
          completedCount += 1;
        } else {
          activeCount += 1;
          workloadScore += PRIORITY_WEIGHT[task.priority];
          if (isOverdue) {
            workloadScore += OVERDUE_PENALTY;
          }
        }

        if (task.status === TaskStatus.BLOCKED) {
          blockedCount += 1;
        }
        if (isOverdue) {
          overdueCount += 1;
        }
      }

      const weightedWorkloadScore = Math.round(
        workloadScore * (user.seniority ? SENIORITY_WORKLOAD_MULTIPLIER[user.seniority] : 1),
      );

      return {
        user: {
          id: user.id,
          name: user.name,
          email: user.email,
          role: user.role,
          customRoleId: user.customRoleId,
          customRole: user.customRole,
          seniority: user.seniority,
          managerId: user.managerId,
        },
        activeCount,
        completedCount,
        blockedCount,
        overdueCount,
        workloadScore: weightedWorkloadScore,
      };
    });

    return { members, tasks, memberStats };
  }

  async getAdminDashboard(actingUser: { id: string; role: Role; workspaceId: string }) {
    const { tasks, memberStats } = await this.computeMemberWorkloads(actingUser);

    const totals = memberStats.reduce(
      (acc, m) => ({
        active: acc.active + m.activeCount,
        completed: acc.completed + m.completedCount,
        blocked: acc.blocked + m.blockedCount,
        overdue: acc.overdue + m.overdueCount,
      }),
      { active: 0, completed: 0, blocked: 0, overdue: 0 },
    );

    // How much of the team's active capacity is going to each kind of work
    // (new features vs. bug-fixing vs. routine tasks vs. application
    // changes) — same reduction as the per-member workload above, grouped by
    // type across all visible members instead of by person.
    const capacityByTypeMap = new Map<TaskType, { activeCount: number; workloadScore: number }>();
    for (const type of TYPE_ORDER) capacityByTypeMap.set(type, { activeCount: 0, workloadScore: 0 });
    for (const task of tasks) {
      if (task.status === TaskStatus.DONE) continue;
      const entry = capacityByTypeMap.get(task.type)!;
      entry.activeCount += 1;
      entry.workloadScore += PRIORITY_WEIGHT[task.priority];
    }
    const capacityByType = TYPE_ORDER.map((type) => ({ type, ...capacityByTypeMap.get(type)! }));

    return { members: memberStats, totals, capacityByType };
  }

  /**
   * Rolls the same per-member numbers from computeMemberWorkloads() up by
   * team membership — no separate task query, just a different grouping of
   * the same live numbers already shown per-person on the admin dashboard.
   * "Progress" here is a live completion rate (completed / total), not the
   * manually-typed Project.progress field, which nothing in this app keeps
   * in sync with actual task completion.
   */
  async getTeamProgress(actingUser: { id: string; role: Role; workspaceId: string }) {
    const { memberStats } = await this.computeMemberWorkloads(actingUser);
    const statsByUserId = new Map(memberStats.map((m) => [m.user.id, m]));

    const teams = await this.prisma.team.findMany({
      where: {
        // Workspace isolation first, then the admin-sees-all vs lead-sees-own
        // branch within that workspace.
        workspaceId: actingUser.workspaceId,
        ...(actingUser.role === Role.ADMIN ? {} : { leadId: actingUser.id }),
      },
      include: {
        members: { select: { userId: true } },
        lead: { select: { id: true, name: true } },
      },
      orderBy: { name: 'asc' },
    });

    return teams.map((team) => {
      const teamStats = team.members
        .map((m) => statsByUserId.get(m.userId))
        .filter((s): s is (typeof memberStats)[number] => !!s);

      const totals = teamStats.reduce(
        (acc, m) => ({
          active: acc.active + m.activeCount,
          completed: acc.completed + m.completedCount,
          blocked: acc.blocked + m.blockedCount,
          overdue: acc.overdue + m.overdueCount,
          workloadScore: acc.workloadScore + m.workloadScore,
        }),
        { active: 0, completed: 0, blocked: 0, overdue: 0, workloadScore: 0 },
      );
      const totalTasks = totals.active + totals.completed;

      return {
        team: { id: team.id, name: team.name, lead: team.lead },
        memberCount: team.members.length,
        ...totals,
        completionRate:
          totalTasks > 0 ? Math.round((totals.completed / totalTasks) * 100) : null,
      };
    });
  }

  /**
   * Who is currently blocked, on what, and for how long — grouped by
   * person so a manager sees the whole picture per teammate at a glance,
   * not just a scattered count. A task shared by several assignees appears
   * under every one of them, same attribution rule as everywhere else
   * multi-assignee touches a rollup.
   */
  async getBlockers(actingUser: { id: string; role: Role; workspaceId: string }) {
    const members = await this.usersService.findVisibleForManager(actingUser);
    const memberIds = members.map((m) => m.id);

    const tasks = memberIds.length
      ? await this.prisma.task.findMany({
          where: {
            workspaceId: actingUser.workspaceId,
            status: TaskStatus.BLOCKED,
            assignees: { some: { userId: { in: memberIds } } },
          },
          select: {
            id: true,
            sequenceNumber: true,
            title: true,
            blockedReason: true,
            blockerCategory: true,
            blockedAt: true,
            project: { select: { id: true, name: true } },
            assignees: {
              select: { user: { select: { id: true, name: true, seniority: true } } },
            },
          },
          orderBy: { blockedAt: 'asc' },
        })
      : [];

    const now = new Date();
    const byUserId = new Map<
      string,
      {
        user: { id: string; name: string; seniority: (typeof members)[number]['seniority'] };
        blockers: Array<{
          taskId: string;
          sequenceNumber: number;
          title: string;
          reason: string | null;
          category: (typeof tasks)[number]['blockerCategory'];
          blockedHours: number;
          project: { id: string; name: string } | null;
        }>;
      }
    >();

    for (const task of tasks) {
      const blockedHours = task.blockedAt
        ? Math.floor((now.getTime() - task.blockedAt.getTime()) / (1000 * 60 * 60))
        : 0;
      for (const { user } of task.assignees) {
        if (!memberIds.includes(user.id)) continue;
        if (!byUserId.has(user.id)) {
          byUserId.set(user.id, { user, blockers: [] });
        }
        byUserId.get(user.id)!.blockers.push({
          taskId: task.id,
          sequenceNumber: task.sequenceNumber,
          title: task.title,
          reason: task.blockedReason,
          category: task.blockerCategory,
          blockedHours,
          project: task.project,
        });
      }
    }

    return Array.from(byUserId.values())
      .map((entry) => ({
        ...entry,
        blockers: entry.blockers.sort((a, b) => b.blockedHours - a.blockedHours),
      }))
      .sort((a, b) => b.blockers.length - a.blockers.length);
  }

  /**
   * Assign-time suggestion — deterministic, no AI call (an interactive,
   * in-the-form suggestion needs to be fast and needs its reasoning to be
   * checkable against real numbers, not an AI sentence someone has to
   * trust blind). Ranks the same workload score used everywhere else by
   * ascending load, and — only for high-risk work — excludes interns
   * unless that would leave no one eligible at all.
   */
  async suggestAssignee(
    actingUser: { id: string; role: Role; workspaceId: string },
    params: { type?: TaskType; priority?: Priority; severity?: BugSeverity },
  ) {
    const { memberStats } = await this.computeMemberWorkloads(actingUser);

    const isHighRisk =
      params.severity === BugSeverity.SEV1 ||
      params.severity === BugSeverity.SEV2 ||
      params.priority === Priority.CRITICAL;

    let eligible = memberStats.filter((m) => m.user.role !== Role.REVIEWER);

    let internsExcluded = false;
    if (isHighRisk) {
      const nonIntern = eligible.filter((m) => m.user.seniority !== 'INTERN');
      if (nonIntern.length > 0) {
        eligible = nonIntern;
        internsExcluded = true;
      }
    }

    const ranked = [...eligible]
      .sort((a, b) => a.workloadScore - b.workloadScore)
      .slice(0, 3);

    const candidates = ranked.map((m) => {
      const parts = [
        `Workload score ${m.workloadScore} (${m.activeCount} active task${m.activeCount === 1 ? '' : 's'})`,
      ];
      if (internsExcluded) {
        parts.push('not suggesting interns for this severity');
      }
      return {
        user: { id: m.user.id, name: m.user.name, seniority: m.user.seniority },
        workloadScore: m.workloadScore,
        activeCount: m.activeCount,
        reason: parts.join(' — '),
      };
    });

    const note =
      isHighRisk && !internsExcluded && eligible.some((m) => m.user.seniority === 'INTERN')
        ? 'No senior or junior available — showing interns; consider pairing with a senior.'
        : null;

    return { candidates, note };
  }

  /**
   * Per-user breakdown of what's due in a given window, for the admin
   * overview's Today / Tomorrow / This week / Next fortnight / Upcoming
   * month filter. Unlike getAdminDashboard's snapshot counts, this returns
   * the actual tasks so an admin can see who has what due when.
   */
  async getAdminTaskOverview(
    actingUser: { id: string; role: Role; workspaceId: string },
    range: AdminOverviewRange,
  ) {
    const members = await this.usersService.findVisibleForManager(actingUser);
    const memberIds = members.map((m) => m.id);
    const { from, to } = getRangeBoundaries(range);

    // A task belongs to a window if it's due in it OR starts in it — a task
    // whose start date is today should show under "Today" even if it's due
    // later. TODAY additionally pulls in tasks actively IN_PROGRESS.
    const dueDateInRange = { dueDate: { gte: from, lt: to } };
    const startDateInRange = { startDate: { gte: from, lt: to } };
    const rangeCondition =
      range === 'TODAY'
        ? [dueDateInRange, startDateInRange, { status: TaskStatus.IN_PROGRESS }]
        : [dueDateInRange, startDateInRange];

    const tasks = memberIds.length
      ? await this.prisma.task.findMany({
          where: {
            workspaceId: actingUser.workspaceId,
            assignees: { some: { userId: { in: memberIds } } },
            status: { not: TaskStatus.DONE },
            OR: rangeCondition,
          },
          include: DASHBOARD_TASK_INCLUDE,
          orderBy: { dueDate: 'asc' },
        })
      : [];

    const tasksByUser = new Map<string, typeof tasks>();
    for (const id of memberIds) tasksByUser.set(id, []);
    for (const task of tasks) {
      for (const { userId } of task.assignees) {
        tasksByUser.get(userId)?.push(task);
      }
    }

    return {
      range,
      from: from.toISOString(),
      to: to.toISOString(),
      members: members.map((user) => ({
        user: { id: user.id, name: user.name, email: user.email, role: user.role },
        tasks: tasksByUser.get(user.id) ?? [],
      })),
    };
  }
}
