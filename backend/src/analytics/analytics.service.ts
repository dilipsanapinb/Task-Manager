import { Injectable } from '@nestjs/common';
import { BugSeverity, Role, TaskStatus, TaskType } from '@prisma/client';
import { PrismaService } from '../prisma/prisma.service';
import { UsersService } from '../users/users.service';
import { diffDays, formatLocalDate, getRecentWeekStarts } from '../common/date-utils';
import { average, median, round2 } from '../common/math-utils';

const TREND_WEEKS = 8;
const SEVERITY_ORDER: BugSeverity[] = [
  BugSeverity.SEV1,
  BugSeverity.SEV2,
  BugSeverity.SEV3,
  BugSeverity.SEV4,
];

interface CompletedTask {
  taskId: string;
  assigneeIds: string[];
  cycleTimeDays: number;
  leadTimeDays: number | null;
  doneAt: Date;
  type: TaskType;
  severity: BugSeverity | null;
}

@Injectable()
export class AnalyticsService {
  constructor(
    private prisma: PrismaService,
    private usersService: UsersService,
  ) {}

  /**
   * DONE tasks for the manager's visible team, with cycle time (created ->
   * DONE, per Hermes's explicit definition) and lead time (first IN_PROGRESS
   * -> DONE — the "active work" span, inverse of some teams' Kanban jargon
   * but matching what was actually asked for) derived from TaskActivity.
   * Shared by both cycle-time and velocity so "when did this become DONE"
   * is computed once, consistently.
   */
  private async getCompletedTasks(actingUser: { id: string; role: Role; workspaceId: string }): Promise<{
    members: { id: string; name: string }[];
    completed: CompletedTask[];
  }> {
    const members = await this.usersService.findVisibleForManager(actingUser);
    const memberIds = members.map((m) => m.id);

    const doneTasks = memberIds.length
      ? await this.prisma.task.findMany({
          where: {
            workspaceId: actingUser.workspaceId,
            assignees: { some: { userId: { in: memberIds } } },
            status: TaskStatus.DONE,
          },
          select: {
            id: true,
            createdAt: true,
            assignees: { select: { userId: true } },
            type: true,
            severity: true,
          },
        })
      : [];

    const taskIds = doneTasks.map((t) => t.id);
    const statusActivities = taskIds.length
      ? await this.prisma.taskActivity.findMany({
          where: { taskId: { in: taskIds }, field: 'status' },
          select: { taskId: true, newValue: true, createdAt: true },
          orderBy: { createdAt: 'asc' },
        })
      : [];

    const doneAtByTask = new Map<string, Date>();
    const firstInProgressByTask = new Map<string, Date>();
    for (const activity of statusActivities) {
      if (activity.newValue === TaskStatus.DONE) {
        // Ascending order + overwrite-on-each-match = latest DONE transition wins.
        doneAtByTask.set(activity.taskId, activity.createdAt);
      }
      if (activity.newValue === TaskStatus.IN_PROGRESS && !firstInProgressByTask.has(activity.taskId)) {
        firstInProgressByTask.set(activity.taskId, activity.createdAt);
      }
    }

    const completed: CompletedTask[] = doneTasks.map((t) => {
      // Fallback for a task that reached DONE with no matching activity row
      // (shouldn't normally happen — TasksService always logs one — but
      // guards against orphaned/seeded data rather than throwing).
      const doneAt = doneAtByTask.get(t.id) ?? t.createdAt;
      const firstInProgressAt = firstInProgressByTask.get(t.id) ?? null;
      return {
        taskId: t.id,
        assigneeIds: t.assignees.map((a) => a.userId),
        doneAt,
        cycleTimeDays: diffDays(doneAt, t.createdAt),
        leadTimeDays: firstInProgressAt ? diffDays(doneAt, firstInProgressAt) : null,
        type: t.type,
        severity: t.severity,
      };
    });

    return { members, completed };
  }

  async getCycleTimeStats(actingUser: { id: string; role: Role; workspaceId: string }) {
    const { members, completed } = await this.getCompletedTasks(actingUser);
    const memberById = new Map(members.map((m) => [m.id, m]));

    const cycleTimes = completed.map((c) => c.cycleTimeDays);
    const leadTimes = completed.map((c) => c.leadTimeDays).filter((v): v is number => v !== null);

    const byMemberMap = new Map<string, number[]>();
    for (const c of completed) {
      // Attribute the full cycle-time sample to every assignee on the
      // task, not split — the whole task was real, completed work for
      // each of them.
      for (const assigneeId of c.assigneeIds) {
        if (!byMemberMap.has(assigneeId)) byMemberMap.set(assigneeId, []);
        byMemberMap.get(assigneeId)!.push(c.cycleTimeDays);
      }
    }
    const byMember = Array.from(byMemberMap.entries())
      .map(([userId, times]) => ({
        user: { id: userId, name: memberById.get(userId)?.name ?? 'Unknown' },
        medianCycleTimeDays: round2(median(times)),
        avgCycleTimeDays: round2(average(times)),
        completedCount: times.length,
      }))
      .sort((a, b) => b.completedCount - a.completedCount);

    const weekStarts = getRecentWeekStarts(TREND_WEEKS);
    const weeklyTrend = weekStarts.map((weekStart, i) => {
      const weekEnd = weekStarts[i + 1] ?? new Date(weekStart.getTime() + 8 * 24 * 60 * 60 * 1000);
      const inWeek = completed.filter((c) => c.doneAt >= weekStart && c.doneAt < weekEnd);
      return {
        weekStart: formatLocalDate(weekStart),
        avgCycleTimeDays: round2(average(inWeek.map((c) => c.cycleTimeDays))),
        completedCount: inWeek.length,
      };
    });

    // MTTR by severity — the same cycle-time metric (created -> DONE) as
    // everything else here, just grouped by severity instead of by member.
    const bySeverityMap = new Map<BugSeverity, number[]>();
    for (const c of completed) {
      if (c.type !== TaskType.BUG || !c.severity) continue;
      if (!bySeverityMap.has(c.severity)) bySeverityMap.set(c.severity, []);
      bySeverityMap.get(c.severity)!.push(c.cycleTimeDays);
    }
    const bugsBySeverity = SEVERITY_ORDER.map((severity) => {
      const times = bySeverityMap.get(severity) ?? [];
      return {
        severity,
        medianDays: round2(median(times)),
        avgDays: round2(average(times)),
        count: times.length,
      };
    });

    return {
      summary: {
        medianCycleTimeDays: round2(median(cycleTimes)),
        avgCycleTimeDays: round2(average(cycleTimes)),
        medianLeadTimeDays: round2(median(leadTimes)),
        avgLeadTimeDays: round2(average(leadTimes)),
        sampleSize: completed.length,
      },
      byMember,
      weeklyTrend,
      bugsBySeverity,
    };
  }

  async getVelocity(actingUser: { id: string; role: Role; workspaceId: string }) {
    const { members, completed } = await this.getCompletedTasks(actingUser);
    const memberById = new Map(members.map((m) => [m.id, m]));
    const weekStarts = getRecentWeekStarts(TREND_WEEKS);

    const bucketForDate = (date: Date) => {
      // Last week-start boundary at or before `date`.
      let bucket = weekStarts[0];
      for (const ws of weekStarts) {
        if (ws <= date) bucket = ws;
      }
      return formatLocalDate(bucket);
    };

    const weeklyTotals = weekStarts.map((ws) => ({ weekStart: formatLocalDate(ws), completedCount: 0 }));
    const totalsByWeek = new Map(weeklyTotals.map((w) => [w.weekStart, w]));

    const byMemberWeekly = new Map<string, Map<string, number>>();
    for (const id of memberById.keys()) {
      byMemberWeekly.set(
        id,
        new Map(weekStarts.map((ws) => [formatLocalDate(ws), 0])),
      );
    }

    for (const c of completed) {
      if (c.doneAt < weekStarts[0]) continue; // outside the trend window
      const key = bucketForDate(c.doneAt);
      const total = totalsByWeek.get(key);
      if (total) total.completedCount += 1;
      for (const assigneeId of c.assigneeIds) {
        const memberWeeks = byMemberWeekly.get(assigneeId);
        if (memberWeeks && memberWeeks.has(key)) {
          memberWeeks.set(key, (memberWeeks.get(key) ?? 0) + 1);
        }
      }
    }

    const byMember = members.map((m) => ({
      user: { id: m.id, name: m.name },
      weeklyTotals: weekStarts.map((ws) => {
        const key = formatLocalDate(ws);
        return { weekStart: key, completedCount: byMemberWeekly.get(m.id)?.get(key) ?? 0 };
      }),
    }));

    return { weeklyTotals, byMember };
  }
}
