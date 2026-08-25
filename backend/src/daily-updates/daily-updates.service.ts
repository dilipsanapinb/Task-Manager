import { Injectable } from '@nestjs/common';
import { Role, TaskStatus } from '@prisma/client';
import { PrismaService } from '../prisma/prisma.service';
import { UsersService } from '../users/users.service';
import { AiProviderService } from '../ai/ai-provider.service';
import { formatLocalDate, parseLocalDate } from '../common/date-utils';
import { UpsertDailyUpdateDto } from './dto/upsert-daily-update.dto';

interface VisibleMember {
  id: string;
  name: string;
  email: string;
  role: Role;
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

  getMine(userId: string, dateStr?: string) {
    const date = parseLocalDate(dateStr);
    return this.prisma.dailyUpdate.findUnique({ where: { userId_date: { userId, date } } });
  }

  async getTeamUpdates(actingUser: { id: string; role: Role }, dateStr?: string) {
    const date = parseLocalDate(dateStr);
    const members = await this.usersService.findVisibleForManager(actingUser);
    const memberIds = members.map((m) => m.id);

    const updates = memberIds.length
      ? await this.prisma.dailyUpdate.findMany({
          where: { userId: { in: memberIds }, date },
        })
      : [];
    const updatesByUser = new Map(updates.map((u) => [u.userId, u]));

    return members.map((user) => ({
      user: { id: user.id, name: user.name, email: user.email, role: user.role },
      text: updatesByUser.get(user.id)?.rawText ?? null,
    }));
  }

  async generateStandup(actingUser: { id: string; role: Role }, dateStr?: string) {
    const date = parseLocalDate(dateStr);
    const dateEnd = new Date(date);
    dateEnd.setDate(dateEnd.getDate() + 1);

    const members = await this.usersService.findVisibleForManager(actingUser);
    const memberIds = members.map((m) => m.id);
    const memberById = new Map<string, VisibleMember>(members.map((m) => [m.id, m]));

    const [updates, tasks] = await Promise.all([
      this.prisma.dailyUpdate.findMany({ where: { userId: { in: memberIds }, date } }),
      this.prisma.task.findMany({
        where: { assignees: { some: { userId: { in: memberIds } } } },
        select: {
          id: true,
          title: true,
          status: true,
          priority: true,
          dueDate: true,
          blockedReason: true,
          assignees: { select: { userId: true } },
          updatedAt: true,
        },
      }),
    ]);

    const updatesByUser = new Map(updates.map((u) => [u.userId, u.rawText]));
    const now = new Date();

    const namesFor = (assignees: { userId: string }[]) => {
      const names = assignees
        .map((a) => memberById.get(a.userId)?.name)
        .filter((name): name is string => !!name);
      return names.length ? names.join(', ') : 'Unassigned';
    };

    const overdue = tasks.filter(
      (t) => t.status !== TaskStatus.DONE && t.dueDate !== null && t.dueDate < now,
    );
    const blocked = tasks.filter((t) => t.status === TaskStatus.BLOCKED);
    const dueOnDate = tasks.filter(
      (t) =>
        t.status !== TaskStatus.DONE &&
        t.dueDate !== null &&
        t.dueDate >= date &&
        t.dueDate < dateEnd,
    );
    const completedOnDate = tasks.filter(
      (t) => t.status === TaskStatus.DONE && t.updatedAt >= date && t.updatedAt < dateEnd,
    );

    const updateLines = members
      .map((m) => {
        const text = updatesByUser.get(m.id);
        return text ? `- ${m.name}: "${text}"` : `- ${m.name}: (no update submitted)`;
      })
      .join('\n');

    const listOrNone = (items: string[]) => (items.length ? items.join('\n') : '(none)');

    const userPrompt = `Date: ${formatLocalDate(date)}

Team member updates:
${updateLines}

Overdue tasks:
${listOrNone(overdue.map((t) => `- [${namesFor(t.assignees)}] ${t.title} (priority ${t.priority}, due ${t.dueDate ? formatLocalDate(t.dueDate) : 'unknown'})`))}

Blocked tasks:
${listOrNone(blocked.map((t) => `- [${namesFor(t.assignees)}] ${t.title}${t.blockedReason ? ` — blocked: ${t.blockedReason}` : ''}`))}

Due on this date:
${listOrNone(dueOnDate.map((t) => `- [${namesFor(t.assignees)}] ${t.title} (priority ${t.priority})`))}

Completed on this date:
${listOrNone(completedOnDate.map((t) => `- [${namesFor(t.assignees)}] ${t.title}`))}`;

    const systemPrompt = `You are writing a concise morning standup summary for a team lead, based on daily updates team members wrote and the current state of their tasks. Respond in markdown with exactly three sections in this order: "## What shipped", "## What's blocked", and "## At risk today". Under each heading, use a short bullet list referencing specific people and task titles from the input. If a section has nothing to report, write "Nothing to report." under it instead of a bullet list. Be strictly factual — only state things present in the input below, never invent people, tasks, or outcomes. If a team member submitted no update, you may note it briefly (e.g. under "At risk today" if it seems relevant), but do not guess what they worked on. Keep the whole thing readable in under a minute.`;

    const standup = await this.aiProviderService.complete(systemPrompt, userPrompt);

    return {
      date: formatLocalDate(date),
      standup,
      updates: members.map((m) => ({ user: m, text: updatesByUser.get(m.id) ?? null })),
    };
  }
}
