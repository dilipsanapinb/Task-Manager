import { Injectable } from '@nestjs/common';
import { Role, SeniorityLevel, TaskStatus } from '@prisma/client';
import { PrismaService } from '../prisma/prisma.service';
import { UsersService } from '../users/users.service';
import { AiProviderService } from '../ai/ai-provider.service';
import { formatLocalDate } from '../common/date-utils';

const STALE_BLOCKER_HOURS = 24; // more sensitive than the 48h notification escalation threshold
const STALE_TASK_DAYS = 5;
const NEEDS_REPLY_HOURS = 24;
// Deliberately the SAME values as NotificationsCronService's nudge
// thresholds (keep in sync manually) — this signal means "already past the
// point where they'd have been auto-nudged", not a separately-invented cutoff.
const AT_RISK_BLOCKED_HOURS = 20;
const AT_RISK_STALE_DAYS = 3;
const AT_RISK_SENIORITIES: SeniorityLevel[] = [SeniorityLevel.INTERN, SeniorityLevel.JUNIOR];
const ACTIVE_STATUSES: TaskStatus[] = [
  TaskStatus.TODO,
  TaskStatus.IN_PROGRESS,
  TaskStatus.REVIEW,
  TaskStatus.TESTING,
];

interface VisibleMember {
  id: string;
  name: string;
  seniority: SeniorityLevel | null;
}

@Injectable()
export class BriefingService {
  constructor(
    private prisma: PrismaService,
    private usersService: UsersService,
    private aiProviderService: AiProviderService,
  ) {}

  async generate(actingUser: { id: string; role: Role }) {
    const members = await this.usersService.findVisibleForManager(actingUser);
    const memberIds = members.map((m) => m.id);
    const memberById = new Map<string, VisibleMember>(members.map((m) => [m.id, m]));
    const namesFor = (assignees: { userId: string }[]) => {
      const names = assignees
        .map((a) => memberById.get(a.userId)?.name)
        .filter((name): name is string => !!name);
      return names.length ? names.join(', ') : 'Unassigned';
    };

    const now = new Date();
    const { startOfToday, startOfTomorrow } = this.getDayBoundaries();
    const staleBlockerThreshold = new Date(now.getTime() - STALE_BLOCKER_HOURS * 60 * 60 * 1000);
    const staleTaskThreshold = new Date(now.getTime() - STALE_TASK_DAYS * 24 * 60 * 60 * 1000);
    const needsReplyThreshold = new Date(now.getTime() - NEEDS_REPLY_HOURS * 60 * 60 * 1000);

    const [tasks, recentComments] = await Promise.all([
      this.prisma.task.findMany({
        where: { assignees: { some: { userId: { in: memberIds } } } },
        select: {
          id: true,
          title: true,
          status: true,
          priority: true,
          dueDate: true,
          blockedAt: true,
          blockedReason: true,
          assignees: { select: { userId: true } },
          updatedAt: true,
        },
      }),
      this.prisma.taskComment.findMany({
        where: { task: { assignees: { some: { userId: { in: memberIds } } } } },
        select: { taskId: true, userId: true, createdAt: true },
        orderBy: { createdAt: 'desc' },
      }),
    ]);

    const overdue = tasks.filter(
      (t) => t.status !== TaskStatus.DONE && t.dueDate !== null && t.dueDate < now,
    );
    const staleBlockers = tasks.filter(
      (t) =>
        t.status === TaskStatus.BLOCKED &&
        t.blockedAt !== null &&
        t.blockedAt <= staleBlockerThreshold,
    );
    const dueToday = tasks.filter(
      (t) =>
        t.status !== TaskStatus.DONE &&
        t.dueDate !== null &&
        t.dueDate >= startOfToday &&
        t.dueDate < startOfTomorrow,
    );
    const staleTasks = tasks.filter(
      (t) => ACTIVE_STATUSES.includes(t.status) && t.updatedAt <= staleTaskThreshold,
    );

    // Interns/juniors who look quietly stuck — already past the point
    // where the automatic nudge would have pinged them. A people signal,
    // not a task signal: counts distinct at-risk assignees, not tasks.
    const atRiskBlockedThreshold = new Date(now.getTime() - AT_RISK_BLOCKED_HOURS * 60 * 60 * 1000);
    const atRiskStaleThreshold = new Date(
      now.getTime() - AT_RISK_STALE_DAYS * 24 * 60 * 60 * 1000,
    );
    const atRiskJuniorIds = new Set<string>();
    for (const t of tasks) {
      const isStuckBlocked =
        t.status === TaskStatus.BLOCKED &&
        t.blockedAt !== null &&
        t.blockedAt <= atRiskBlockedThreshold;
      const isStuckStale =
        ACTIVE_STATUSES.includes(t.status) && t.updatedAt <= atRiskStaleThreshold;
      if (!isStuckBlocked && !isStuckStale) continue;
      for (const { userId } of t.assignees) {
        const member = memberById.get(userId);
        if (!member || !member.seniority || !AT_RISK_SENIORITIES.includes(member.seniority)) continue;
        atRiskJuniorIds.add(userId);
      }
    }
    const atRiskJuniorNames = Array.from(atRiskJuniorIds).map(
      (id) => memberById.get(id)?.name ?? 'Unassigned',
    );

    // Latest comment per task; flag if it's not from the assignee and old enough to expect a reply.
    const latestCommentByTask = new Map<string, (typeof recentComments)[number]>();
    for (const comment of recentComments) {
      if (!latestCommentByTask.has(comment.taskId)) {
        latestCommentByTask.set(comment.taskId, comment);
      }
    }
    const taskById = new Map(tasks.map((t) => [t.id, t]));
    const needsReply = Array.from(latestCommentByTask.values()).filter((c) => {
      const task = taskById.get(c.taskId);
      return (
        task &&
        task.assignees.length > 0 &&
        !task.assignees.some((a) => a.userId === c.userId) &&
        c.createdAt <= needsReplyThreshold
      );
    });

    const listOrNone = (items: string[]) => (items.length ? items.join('\n') : '(none)');

    const userPrompt = `Overdue tasks:
${listOrNone(overdue.map((t) => `- [${namesFor(t.assignees)}] ${t.title} (priority ${t.priority}, due ${t.dueDate ? formatLocalDate(t.dueDate) : 'unknown'})`))}

Blockers open more than ${STALE_BLOCKER_HOURS}h:
${listOrNone(staleBlockers.map((t) => `- [${namesFor(t.assignees)}] ${t.title}${t.blockedReason ? ` — ${t.blockedReason}` : ''}`))}

Due today:
${listOrNone(dueToday.map((t) => `- [${namesFor(t.assignees)}] ${t.title} (priority ${t.priority})`))}

Tasks with no activity in ${STALE_TASK_DAYS}+ days (possibly stalled):
${listOrNone(staleTasks.map((t) => `- [${namesFor(t.assignees)}] ${t.title} (status ${t.status})`))}

Tasks with a comment awaiting the assignee's reply (${NEEDS_REPLY_HOURS}h+):
${listOrNone(needsReply.map((c) => `- [${namesFor(taskById.get(c.taskId)?.assignees ?? [])}] ${taskById.get(c.taskId)?.title}`))}

Interns/juniors who appear stuck (blocked or silent past the auto-nudge window):
${listOrNone(atRiskJuniorNames)}`;

    const systemPrompt = `You are writing a concise morning briefing for a team lead — the first thing they read each day. You're given six categories of risk signals already computed from the database (overdue, stale blockers, due today, stalled tasks, comments awaiting reply, and interns/juniors who appear stuck). Write a short, plain-English briefing of at most 10 lines total, ordered by urgency (most urgent first), that tells the lead exactly what needs their attention today and why. Reference specific people and task titles. Group related items in one line where sensible rather than listing every single task. If a category is empty, do not mention it at all — do not pad the briefing with "nothing to report" lines. Be strictly factual: only state what's in the input, never invent people, tasks, or reasons. End with one short line naming the single most urgent thing to act on first, prefixed with "**Top priority:**".`;

    const briefing = await this.aiProviderService.complete(systemPrompt, userPrompt);

    return {
      generatedAt: now.toISOString(),
      briefing,
      signals: {
        overdueCount: overdue.length,
        staleBlockersCount: staleBlockers.length,
        dueTodayCount: dueToday.length,
        staleTasksCount: staleTasks.length,
        needsReplyCount: needsReply.length,
        atRiskJuniorsCount: atRiskJuniorIds.size,
      },
    };
  }

  private getDayBoundaries() {
    const startOfToday = new Date();
    startOfToday.setHours(0, 0, 0, 0);
    const startOfTomorrow = new Date(startOfToday);
    startOfTomorrow.setDate(startOfTomorrow.getDate() + 1);
    return { startOfToday, startOfTomorrow };
  }
}
