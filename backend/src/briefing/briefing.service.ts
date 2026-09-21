import { ForbiddenException, Injectable, NotFoundException } from '@nestjs/common';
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
  TaskStatus.RESEARCH,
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

  async generate(actingUser: { id: string; role: Role; workspaceId: string }) {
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
        where: {
          workspaceId: actingUser.workspaceId,
          assignees: { some: { userId: { in: memberIds } } },
        },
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
        where: {
          task: {
            workspaceId: actingUser.workspaceId,
            assignees: { some: { userId: { in: memberIds } } },
          },
        },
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

  /**
   * Weekly team review for a lead: what shipped over the last 7 days, what's
   * still at risk, and who needs attention — the raw material for the plan's
   * weekly planning/review meeting. Same visibility scope as the daily
   * briefing.
   */
  async generateWeekly(actingUser: { id: string; role: Role; workspaceId: string }) {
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
    const weekAgo = new Date(now.getTime() - 7 * 24 * 60 * 60 * 1000);

    const tasks = memberIds.length
      ? await this.prisma.task.findMany({
          where: {
            workspaceId: actingUser.workspaceId,
            assignees: { some: { userId: { in: memberIds } } },
          },
          select: {
            id: true,
            title: true,
            status: true,
            priority: true,
            dueDate: true,
            updatedAt: true,
            blockedReason: true,
            assignees: { select: { userId: true } },
          },
        })
      : [];

    const completedThisWeek = tasks.filter(
      (t) => t.status === TaskStatus.DONE && t.updatedAt >= weekAgo,
    );
    const stillBlocked = tasks.filter((t) => t.status === TaskStatus.BLOCKED);
    const overdue = tasks.filter(
      (t) => t.status !== TaskStatus.DONE && t.dueDate !== null && t.dueDate < now,
    );

    // Per-member throughput over the window.
    const completedByUser = new Map<string, number>();
    for (const m of members) completedByUser.set(m.id, 0);
    for (const t of completedThisWeek) {
      for (const { userId } of t.assignees) {
        if (completedByUser.has(userId)) {
          completedByUser.set(userId, (completedByUser.get(userId) ?? 0) + 1);
        }
      }
    }

    const listOrNone = (items: string[]) => (items.length ? items.join('\n') : '(none)');

    const userPrompt = `Window: last 7 days (since ${formatLocalDate(weekAgo)}).

Completed this week:
${listOrNone(completedThisWeek.map((t) => `- [${namesFor(t.assignees)}] ${t.title}`))}

Per-member completed count:
${listOrNone(members.map((m) => `- ${m.name}: ${completedByUser.get(m.id) ?? 0}`))}

Still blocked:
${listOrNone(stillBlocked.map((t) => `- [${namesFor(t.assignees)}] ${t.title}${t.blockedReason ? ` — ${t.blockedReason}` : ''}`))}

Currently overdue:
${listOrNone(overdue.map((t) => `- [${namesFor(t.assignees)}] ${t.title} (priority ${t.priority}, due ${t.dueDate ? formatLocalDate(t.dueDate) : 'unknown'})`))}`;

    const systemPrompt = `You are writing a concise weekly team review for a team lead, based on the last 7 days of task activity. Respond in markdown with exactly these sections in order: "## Shipped this week", "## Still at risk", "## Who needs attention", and "## Suggested focus next week". Under each heading use short bullets referencing specific people and task titles from the input. Use the per-member completed counts to note who shipped a lot and who shipped little (but do not scold — frame it as where to check in). If a section has nothing to report, write "Nothing to report." Be strictly factual: only use what's in the input, never invent people, tasks, or numbers. Keep it readable in about a minute.`;

    const review = await this.aiProviderService.complete(systemPrompt, userPrompt);

    return {
      generatedAt: now.toISOString(),
      review,
      signals: {
        completedCount: completedThisWeek.length,
        stillBlockedCount: stillBlocked.length,
        overdueCount: overdue.length,
        memberCount: members.length,
      },
    };
  }

  /**
   * A per-report 1:1 prep sheet: talking points grounded in that person's
   * last week of work, aligned to the plan's weekly one-to-one questions
   * (problems faced, support needed, causes of delay, task clarity, growth).
   * A drafting aid for the lead — not an evaluation stored anywhere.
   */
  async generateOneOnOne(
    actingUser: { id: string; role: Role; workspaceId: string },
    targetUserId: string,
  ) {
    // Visibility: an admin can prep for anyone; a team lead only for people
    // they actually manage (same rule as the rest of the manager surfaces).
    if (actingUser.role !== Role.ADMIN) {
      const visible = await this.usersService.findVisibleForManager(actingUser);
      if (!visible.some((m) => m.id === targetUserId)) {
        throw new ForbiddenException('You can only prepare 1:1s for people you manage');
      }
    }

    const target = await this.prisma.user.findUnique({
      where: { id: targetUserId },
      select: { id: true, name: true, seniority: true, developmentStage: true, isActive: true },
    });
    if (!target) {
      throw new NotFoundException('User not found');
    }

    const now = new Date();
    const weekAgo = new Date(now.getTime() - 7 * 24 * 60 * 60 * 1000);
    const staleThreshold = new Date(now.getTime() - 5 * 24 * 60 * 60 * 1000);

    const [tasks, dailyUpdateCount] = await Promise.all([
      this.prisma.task.findMany({
        where: {
          workspaceId: actingUser.workspaceId,
          assignees: { some: { userId: targetUserId } },
        },
        select: {
          title: true,
          status: true,
          priority: true,
          dueDate: true,
          updatedAt: true,
          blockedAt: true,
          blockedReason: true,
        },
      }),
      this.prisma.dailyUpdate.count({
        where: { userId: targetUserId, date: { gte: weekAgo } },
      }),
    ]);

    const completed = tasks.filter(
      (t) => t.status === TaskStatus.DONE && t.updatedAt >= weekAgo,
    );
    const active = tasks.filter((t) => t.status !== TaskStatus.DONE);
    const blocked = tasks.filter((t) => t.status === TaskStatus.BLOCKED);
    const overdue = active.filter((t) => t.dueDate !== null && t.dueDate < now);
    const stalled = tasks.filter(
      (t) => ACTIVE_STATUSES.includes(t.status) && t.updatedAt <= staleThreshold,
    );

    const listOrNone = (items: string[]) => (items.length ? items.join('\n') : '(none)');
    const hoursBlocked = (blockedAt: Date | null) =>
      blockedAt ? Math.floor((now.getTime() - blockedAt.getTime()) / (1000 * 60 * 60)) : 0;

    const userPrompt = `Person: ${target.name}${
      target.seniority ? ` (seniority ${target.seniority})` : ''
    }${target.developmentStage ? ` (development stage ${target.developmentStage})` : ''}
Daily updates submitted in the last 7 days: ${dailyUpdateCount} of 7 working-day maximum.

Completed in the last 7 days:
${listOrNone(completed.map((t) => `- ${t.title}`))}

Currently active tasks:
${listOrNone(active.map((t) => `- ${t.title} (status ${t.status}, priority ${t.priority}${t.dueDate ? `, due ${formatLocalDate(t.dueDate)}` : ''})`))}

Blocked:
${listOrNone(blocked.map((t) => `- ${t.title} — blocked ${hoursBlocked(t.blockedAt)}h${t.blockedReason ? `: ${t.blockedReason}` : ''}`))}

Overdue:
${listOrNone(overdue.map((t) => `- ${t.title} (due ${t.dueDate ? formatLocalDate(t.dueDate) : 'unknown'})`))}

No activity in 5+ days (possibly stalled):
${listOrNone(stalled.map((t) => `- ${t.title} (status ${t.status})`))}`;

    const systemPrompt = `You are preparing a short 1:1 talking-points sheet for a team lead about one of their team members, grounded strictly in the data below. Respond in markdown with these sections in order: "## Wins to acknowledge", "## Where they may need support", "## Likely causes of delay", "## Questions to ask". The questions section should draw on the standard 1:1 themes: what problems they faced, where they need support, what caused any delays, whether their current tasks are clear, and how they're progressing. Use specific task titles and the blocked/overdue/stalled signals. Consider the daily-update submission rate as a communication signal (but do not assume it means poor work). If a section has nothing to support it, write "Nothing to report." Be strictly factual — never invent tasks, causes, or outcomes not present in the input. Frame everything supportively; this is to help the person, not to build a case against them.`;

    const sheet = await this.aiProviderService.complete(systemPrompt, userPrompt);

    return {
      generatedAt: now.toISOString(),
      user: {
        id: target.id,
        name: target.name,
        seniority: target.seniority,
        developmentStage: target.developmentStage,
      },
      sheet,
      signals: {
        completedCount: completed.length,
        activeCount: active.length,
        blockedCount: blocked.length,
        overdueCount: overdue.length,
        stalledCount: stalled.length,
        dailyUpdateCount,
      },
    };
  }

  /**
   * "Who's ready to level up" — for each intern/junior, gathers objective
   * signals (throughput, how often they're blocked/stalled, update cadence,
   * current stage) and asks the AI to classify each as ready to advance, on
   * track, or needing more support, with a one-line rationale. Turns intern
   * development from something the lead tracks in their head into a
   * suggestion feed. A signal, not a decision — the lead still moves the
   * stage themselves.
   */
  async generateGrowthSignals(actingUser: { id: string; role: Role; workspaceId: string }) {
    const members = await this.usersService.findVisibleForManager(actingUser);
    // Growth tracking is about the least-experienced cohort.
    const cohort = members.filter(
      (m) => m.seniority === SeniorityLevel.INTERN || m.seniority === SeniorityLevel.JUNIOR,
    );

    const now = new Date();
    const monthAgo = new Date(now.getTime() - 30 * 24 * 60 * 60 * 1000);
    const staleThreshold = new Date(now.getTime() - STALE_TASK_DAYS * 24 * 60 * 60 * 1000);
    const twoWeeksAgo = new Date(now.getTime() - 14 * 24 * 60 * 60 * 1000);

    const perMember = await Promise.all(
      cohort.map(async (m) => {
        const [tasks, dailyUpdateCount] = await Promise.all([
          this.prisma.task.findMany({
            where: {
              workspaceId: actingUser.workspaceId,
              assignees: { some: { userId: m.id } },
            },
            select: { status: true, updatedAt: true, dueDate: true },
          }),
          this.prisma.dailyUpdate.count({
            where: { userId: m.id, date: { gte: twoWeeksAgo } },
          }),
        ]);
        const completedLast30 = tasks.filter(
          (t) => t.status === TaskStatus.DONE && t.updatedAt >= monthAgo,
        ).length;
        const active = tasks.filter((t) => t.status !== TaskStatus.DONE);
        const blockedCount = tasks.filter((t) => t.status === TaskStatus.BLOCKED).length;
        const stalledCount = active.filter(
          (t) => ACTIVE_STATUSES.includes(t.status) && t.updatedAt <= staleThreshold,
        ).length;
        const overdueCount = active.filter(
          (t) => t.dueDate !== null && t.dueDate < now,
        ).length;
        return {
          user: {
            id: m.id,
            name: m.name,
            seniority: m.seniority,
            developmentStage: m.developmentStage,
          },
          stats: {
            completedLast30,
            activeCount: active.length,
            blockedCount,
            stalledCount,
            overdueCount,
            dailyUpdateCount,
          },
        };
      }),
    );

    if (perMember.length === 0) {
      return { generatedAt: now.toISOString(), members: [] };
    }

    const systemPrompt = `You help a team lead track how their interns and juniors are developing. The progression is: DEPENDENT -> GUIDED -> COLLABORATIVE -> INDEPENDENT -> MODULE_OWNER. Given objective signals per person, classify each as one of "READY_TO_ADVANCE" (consistently delivering with little friction — a candidate to move up a stage), "ON_TRACK" (progressing normally, no change needed), or "NEEDS_SUPPORT" (stuck, frequently blocked/stalled, or quiet — needs the lead's attention).

You MUST respond with ONLY valid JSON matching exactly this schema, no prose, no markdown fences, no extra keys:
{
  "signals": [
    { "userId": string, "signal": "READY_TO_ADVANCE" | "ON_TRACK" | "NEEDS_SUPPORT", "rationale": string }
  ]
}

Rules:
- Return exactly one entry per person listed, using their exact userId.
- "rationale" is one short, factual sentence citing the signals (throughput, blocked/stalled, update cadence). Never invent data.
- High completion with low blocked/stalled and steady updates suggests READY_TO_ADVANCE. High blocked/stalled, overdue, or few updates suggests NEEDS_SUPPORT. Otherwise ON_TRACK.

Respond with ONLY the JSON object.`;

    const userPrompt = `People (classify each, one entry per userId):
${perMember
  .map(
    (p) =>
      `userId ${p.user.id} — ${p.user.name} (seniority ${p.user.seniority}, stage ${
        p.user.developmentStage ?? 'unset'
      }): completed ${p.stats.completedLast30} in last 30d, ${p.stats.activeCount} active, ${
        p.stats.blockedCount
      } blocked, ${p.stats.stalledCount} stalled, ${p.stats.overdueCount} overdue, ${
        p.stats.dailyUpdateCount
      } daily updates in last 14 days`,
  )
  .join('\n')}`;

    let signalsById = new Map<string, { signal: string; rationale: string }>();
    try {
      const ai = await this.aiProviderService.completeJson<{
        signals: { userId: string; signal: string; rationale: string }[];
      }>(systemPrompt, userPrompt);
      signalsById = new Map(
        (ai.signals ?? []).map((s) => [s.userId, { signal: s.signal, rationale: s.rationale }]),
      );
    } catch {
      // If the AI is unavailable, still return the objective stats without a
      // classification rather than failing the whole endpoint.
      signalsById = new Map();
    }

    const VALID = new Set(['READY_TO_ADVANCE', 'ON_TRACK', 'NEEDS_SUPPORT']);
    const membersOut = perMember.map((p) => {
      const ai = signalsById.get(p.user.id);
      const signal = ai && VALID.has(ai.signal) ? ai.signal : 'ON_TRACK';
      return {
        user: p.user,
        stats: p.stats,
        signal,
        rationale: ai?.rationale ?? 'No AI classification available.',
      };
    });

    return { generatedAt: now.toISOString(), members: membersOut };
  }

  private getDayBoundaries() {
    const startOfToday = new Date();
    startOfToday.setHours(0, 0, 0, 0);
    const startOfTomorrow = new Date(startOfToday);
    startOfTomorrow.setDate(startOfTomorrow.getDate() + 1);
    return { startOfToday, startOfTomorrow };
  }
}
