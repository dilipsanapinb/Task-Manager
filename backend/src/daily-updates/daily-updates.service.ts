import { Injectable } from '@nestjs/common';
import { Role, TaskStatus } from '@prisma/client';
import { PrismaService } from '../prisma/prisma.service';
import { UsersService } from '../users/users.service';
import { AiProviderService } from '../ai/ai-provider.service';
import {
  formatLocalDate,
  parseLocalDate,
  previousWorkingDay,
} from '../common/date-utils';
import { UpsertDailyUpdateDto } from './dto/upsert-daily-update.dto';

export interface VisibleMember {
  id: string;
  name: string;
  email: string;
  role: Role;
}

interface TaskRef {
  sequenceNumber: number;
  title: string;
}
interface StatusChangeRef {
  sequenceNumber: number;
  title: string;
  from: string | null;
  to: string | null;
}
interface BlockedRef {
  sequenceNumber: number;
  title: string;
  reason: string | null;
}

/**
 * A team member's automatically-captured task activity for a single day —
 * derived entirely from existing data (TaskAssignee.assignedAt and the
 * status-change TaskActivity rows), so it stays in sync with reality without
 * anyone typing it. `blocked` is the member's *current* blocked tasks (a
 * standing "pending" signal), the rest are scoped to the day.
 */
export interface MemberDayActivity {
  pickedUp: TaskRef[];
  statusChanges: StatusChangeRef[];
  completed: TaskRef[];
  blocked: BlockedRef[];
}

function emptyActivity(): MemberDayActivity {
  return { pickedUp: [], statusChanges: [], completed: [], blocked: [] };
}

@Injectable()
export class DailyUpdatesService {
  constructor(
    private prisma: PrismaService,
    private usersService: UsersService,
    private aiProviderService: AiProviderService,
  ) {}

  async upsert(userId: string, dto: UpsertDailyUpdateDto) {
    const date = parseLocalDate(dto.date);
    return this.prisma.dailyUpdate.upsert({
      where: { userId_date: { userId, date } },
      create: { userId, date, rawText: dto.text },
      update: { rawText: dto.text },
    });
  }

  /**
   * A member's own view for a day: their manually-written update (if any)
   * plus the task activity automatically captured for that day.
   */
  async getMine(userId: string, workspaceId: string, dateStr?: string) {
    const date = parseLocalDate(dateStr);
    const { dayStart, dayEnd } = this.dayWindow(date);
    const [update, activityByUser] = await Promise.all([
      this.prisma.dailyUpdate.findUnique({ where: { userId_date: { userId, date } } }),
      this.gatherMemberActivity([userId], dayStart, dayEnd, workspaceId),
    ]);
    return { update, activity: activityByUser.get(userId) ?? emptyActivity() };
  }

  /**
   * Team roster for a day, each with their manual update text and their
   * auto-captured task activity, so a manager can see picked-up tasks and
   * status changes next to what the person wrote.
   */
  async getTeamUpdates(actingUser: { id: string; role: Role; workspaceId: string }, dateStr?: string) {
    const date = parseLocalDate(dateStr);
    const { dayStart, dayEnd } = this.dayWindow(date);
    const members = await this.usersService.findVisibleForManager(actingUser);
    const memberIds = members.map((m) => m.id);

    const [updates, activityByUser] = await Promise.all([
      this.prisma.dailyUpdate.findMany({ where: { userId: { in: memberIds }, date } }),
      this.gatherMemberActivity(memberIds, dayStart, dayEnd, actingUser.workspaceId),
    ]);
    const updatesByUser = new Map(updates.map((u) => [u.userId, u]));

    return members.map((user) => ({
      user: { id: user.id, name: user.name, email: user.email, role: user.role },
      text: updatesByUser.get(user.id)?.rawText ?? null,
      activity: activityByUser.get(user.id) ?? emptyActivity(),
    }));
  }

  /**
   * The scrum standup: run today, it discusses the previous *working* day.
   * Returns today as the standup date, the working day it's about, and per
   * member their submitted update + captured activity — plus an AI-written
   * consolidated summary that fuses both.
   */
  async generateStandup(actingUser: { id: string; role: Role; workspaceId: string }, dateStr?: string) {
    const standupDate = parseLocalDate(dateStr); // defaults to today
    const activityDate = previousWorkingDay(standupDate);
    const { dayStart, dayEnd } = this.dayWindow(activityDate);

    const members = await this.usersService.findVisibleForManager(actingUser);
    const memberIds = members.map((m) => m.id);

    const [updates, activityByUser] = await Promise.all([
      this.prisma.dailyUpdate.findMany({ where: { userId: { in: memberIds }, date: activityDate } }),
      this.gatherMemberActivity(memberIds, dayStart, dayEnd, actingUser.workspaceId),
    ]);
    const updatesByUser = new Map(updates.map((u) => [u.userId, u.rawText]));

    const perMember = members.map((m) => ({
      user: { id: m.id, name: m.name, email: m.email, role: m.role } as VisibleMember,
      text: updatesByUser.get(m.id) ?? null,
      activity: activityByUser.get(m.id) ?? emptyActivity(),
    }));

    const standup = await this.writeStandup(activityDate, perMember);

    return {
      standupDate: formatLocalDate(standupDate),
      activityDate: formatLocalDate(activityDate),
      standup,
      members: perMember,
    };
  }

  // ── helpers ──────────────────────────────────────────────────────────────

  private dayWindow(date: Date) {
    const dayStart = new Date(date);
    dayStart.setHours(0, 0, 0, 0);
    const dayEnd = new Date(dayStart);
    dayEnd.setDate(dayEnd.getDate() + 1);
    return { dayStart, dayEnd };
  }

  /**
   * Builds each member's captured activity for the [dayStart, dayEnd) window
   * from existing records — nothing is stored specifically for this:
   *  - pickedUp: tasks whose assignment to the member landed that day.
   *  - statusChanges/completed: status-change activity rows that day on
   *    tasks the member is assigned to (completed = moved to DONE).
   *  - blocked: the member's tasks currently sitting in BLOCKED (a standing
   *    "pending" signal, not day-scoped).
   */
  private async gatherMemberActivity(
    memberIds: string[],
    dayStart: Date,
    dayEnd: Date,
    workspaceId: string,
  ): Promise<Map<string, MemberDayActivity>> {
    const byUser = new Map<string, MemberDayActivity>();
    if (memberIds.length === 0) return byUser;
    const ensure = (id: string) => {
      let entry = byUser.get(id);
      if (!entry) {
        entry = emptyActivity();
        byUser.set(id, entry);
      }
      return entry;
    };

    const [assignments, statusActivities, blockedTasks] = await Promise.all([
      this.prisma.taskAssignee.findMany({
        where: {
          userId: { in: memberIds },
          assignedAt: { gte: dayStart, lt: dayEnd },
          task: { workspaceId },
        },
        select: { userId: true, task: { select: { sequenceNumber: true, title: true } } },
      }),
      this.prisma.taskActivity.findMany({
        where: {
          field: 'status',
          createdAt: { gte: dayStart, lt: dayEnd },
          task: { workspaceId, assignees: { some: { userId: { in: memberIds } } } },
        },
        select: {
          oldValue: true,
          newValue: true,
          createdAt: true,
          task: {
            select: {
              sequenceNumber: true,
              title: true,
              assignees: { select: { userId: true } },
            },
          },
        },
        orderBy: { createdAt: 'asc' },
      }),
      this.prisma.task.findMany({
        where: {
          workspaceId,
          status: TaskStatus.BLOCKED,
          assignees: { some: { userId: { in: memberIds } } },
        },
        select: {
          sequenceNumber: true,
          title: true,
          blockedReason: true,
          assignees: { select: { userId: true } },
        },
      }),
    ]);

    const memberIdSet = new Set(memberIds);

    for (const a of assignments) {
      if (!a.task) continue;
      ensure(a.userId).pickedUp.push({
        sequenceNumber: a.task.sequenceNumber,
        title: a.task.title,
      });
    }

    for (const act of statusActivities) {
      const change: StatusChangeRef = {
        sequenceNumber: act.task.sequenceNumber,
        title: act.task.title,
        from: act.oldValue,
        to: act.newValue,
      };
      for (const { userId } of act.task.assignees) {
        if (!memberIdSet.has(userId)) continue;
        const entry = ensure(userId);
        entry.statusChanges.push(change);
        if (act.newValue === TaskStatus.DONE) {
          entry.completed.push({ sequenceNumber: change.sequenceNumber, title: change.title });
        }
      }
    }

    for (const t of blockedTasks) {
      for (const { userId } of t.assignees) {
        if (!memberIdSet.has(userId)) continue;
        ensure(userId).blocked.push({
          sequenceNumber: t.sequenceNumber,
          title: t.title,
          reason: t.blockedReason,
        });
      }
    }

    return byUser;
  }

  private async writeStandup(
    activityDate: Date,
    perMember: {
      user: VisibleMember;
      text: string | null;
      activity: MemberDayActivity;
    }[],
  ): Promise<string> {
    const listOrNone = (items: string[]) => (items.length ? items.join('; ') : '(none)');

    const blocks = perMember
      .map((m) => {
        const a = m.activity;
        return `### ${m.user.name}
Submitted update: ${m.text ? `"${m.text}"` : '(no update submitted)'}
Completed: ${listOrNone(a.completed.map((t) => `#${t.sequenceNumber} ${t.title}`))}
Picked up: ${listOrNone(a.pickedUp.map((t) => `#${t.sequenceNumber} ${t.title}`))}
Status changes: ${listOrNone(
          a.statusChanges.map((s) => `#${s.sequenceNumber} ${s.title} (${s.from ?? '—'} → ${s.to ?? '—'})`),
        )}
Currently blocked: ${listOrNone(
          a.blocked.map((t) => `#${t.sequenceNumber} ${t.title}${t.reason ? ` — ${t.reason}` : ''}`),
        )}`;
      })
      .join('\n\n');

    const userPrompt = `Previous working day being discussed: ${formatLocalDate(activityDate)}

For each team member, their submitted end-of-day update and the task activity automatically captured that day:

${blocks}`;

    const systemPrompt = `You are producing a consolidated daily standup summary for a team's morning scrum. It covers the previous working day's work, based on each member's submitted update plus automatically captured task activity (tasks picked up, status changes, completions, current blockers). Respond in markdown with exactly these sections in order: "## Completed yesterday", "## Worked on / picked up", "## Blockers & pending", and "## Planned for today". Under each heading use short bullets that reference specific people and task titles (include the #number when given). Draw "Completed yesterday" and "Worked on / picked up" from the captured activity and the updates. Draw "Planned for today" from what members wrote as planned/next plus work still in progress. Draw "Blockers & pending" from currently-blocked tasks and anything a member flagged. Be strictly factual — only use what's provided below, never invent people, tasks, or outcomes. If a section has nothing, write "Nothing to report." Keep it readable in under a minute.`;

    return this.aiProviderService.complete(systemPrompt, userPrompt);
  }
}
