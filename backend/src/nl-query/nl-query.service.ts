import { Injectable } from '@nestjs/common';
import { Role, TaskStatus } from '@prisma/client';
import { PrismaService } from '../prisma/prisma.service';
import { UsersService } from '../users/users.service';
import { DashboardService } from '../dashboard/dashboard.service';
import { AnalyticsService } from '../analytics/analytics.service';
import { ProjectsService } from '../projects/projects.service';
import { AiProviderService, type ToolDefinition } from '../ai/ai-provider.service';
import { diffDays, formatLocalDate } from '../common/date-utils';

function namesFor(assignees: { userId: string }[], memberById: Map<string, string>): string {
  const names = assignees.map((a) => memberById.get(a.userId)).filter((n): n is string => !!n);
  return names.length ? names.join(', ') : 'Unassigned';
}

const TOOLS: ToolDefinition[] = [
  {
    name: 'get_workload_summary',
    description:
      "Per-team-member active/completed/blocked/overdue task counts and a workload score (higher = more loaded). Use for questions like 'who's overloaded' or 'is the team balanced'.",
    parameters: { type: 'object', properties: {}, additionalProperties: false },
  },
  {
    name: 'get_blocked_tasks',
    description:
      "Every currently blocked task across the team, with who it's blocking, why, and how long it's been blocked. Use for 'show everything blocked' style questions.",
    parameters: { type: 'object', properties: {}, additionalProperties: false },
  },
  {
    name: 'get_overdue_tasks',
    description:
      'Every currently overdue (non-DONE, past due date) task across the team, with assignee and how many days overdue.',
    parameters: { type: 'object', properties: {}, additionalProperties: false },
  },
  {
    name: 'get_velocity',
    description:
      "Tasks completed per week for the last 8 weeks, team-wide and per member. Use for 'what did the team finish last week/sprint' or throughput trend questions.",
    parameters: { type: 'object', properties: {}, additionalProperties: false },
  },
  {
    name: 'get_cycle_time_stats',
    description:
      'Median/average cycle time (created→done) and lead time (in-progress→done) across the team, in days.',
    parameters: { type: 'object', properties: {}, additionalProperties: false },
  },
  {
    name: 'get_completed_tasks',
    description:
      "Task titles and assignees completed within a specific date range. Use for 'what did we finish between X and Y' — resolve relative phrases like 'last week' into concrete dates yourself before calling.",
    parameters: {
      type: 'object',
      properties: {
        from_date: { type: 'string', description: 'Start date, YYYY-MM-DD, inclusive' },
        to_date: { type: 'string', description: 'End date, YYYY-MM-DD, inclusive' },
      },
      required: ['from_date', 'to_date'],
      additionalProperties: false,
    },
  },
  {
    name: 'list_projects',
    description:
      'All projects with id, name, and status. Call this first if you need to resolve a project name mentioned by the user before calling get_project_health.',
    parameters: { type: 'object', properties: {}, additionalProperties: false },
  },
  {
    name: 'get_project_health',
    description:
      "A project's health score (0-100), status (ON_TRACK/AT_RISK/OFF_TRACK), and a one-line explanation. Use for 'is <project> on track' questions. Pass the project name as mentioned by the user — it's matched fuzzily.",
    parameters: {
      type: 'object',
      properties: {
        project_name: { type: 'string', description: 'Project name or partial name as the user referred to it' },
      },
      required: ['project_name'],
      additionalProperties: false,
    },
  },
];

@Injectable()
export class NlQueryService {
  constructor(
    private prisma: PrismaService,
    private usersService: UsersService,
    private dashboardService: DashboardService,
    private analyticsService: AnalyticsService,
    private projectsService: ProjectsService,
    private aiProviderService: AiProviderService,
  ) {}

  async ask(question: string, actingUser: { id: string; role: Role; workspaceId: string }) {
    const currentDate = formatLocalDate(new Date());
    const systemPrompt = `You are a data assistant for a team lead using TeamPulse. Today's date is ${currentDate}. Answer the user's question about their team's tasks and projects by calling the available tools to fetch real data — never invent numbers, task titles, or names. If a tool returns no data relevant to the question, say so plainly rather than guessing. Prefer calling multiple tools if the question needs it (e.g. resolving a project name via list_projects before get_project_health). Keep your final answer concise and in plain English, using markdown for lists where it helps readability. Cite specific people, task titles, and numbers from the tool results.`;

    return this.aiProviderService.chatWithTools(systemPrompt, question, TOOLS, (name, args) =>
      this.executeTool(name, args, actingUser),
    );
  }

  private async executeTool(
    name: string,
    args: Record<string, unknown>,
    actingUser: { id: string; role: Role; workspaceId: string },
  ): Promise<unknown> {
    switch (name) {
      case 'get_workload_summary':
        return this.dashboardService.getAdminDashboard(actingUser);
      case 'get_blocked_tasks':
        return this.getBlockedTasks(actingUser);
      case 'get_overdue_tasks':
        return this.getOverdueTasks(actingUser);
      case 'get_velocity':
        return this.analyticsService.getVelocity(actingUser);
      case 'get_cycle_time_stats':
        return this.analyticsService.getCycleTimeStats(actingUser);
      case 'get_completed_tasks':
        return this.getCompletedTasks(
          String(args.from_date ?? ''),
          String(args.to_date ?? ''),
          actingUser,
        );
      case 'list_projects':
        return this.listProjects(actingUser.workspaceId);
      case 'get_project_health':
        return this.getProjectHealthByName(String(args.project_name ?? ''), actingUser.workspaceId);
      default:
        return { error: `Unknown tool: ${name}` };
    }
  }

  private async getBlockedTasks(actingUser: { id: string; role: Role; workspaceId: string }) {
    const members = await this.usersService.findVisibleForManager(actingUser);
    const memberIds = members.map((m) => m.id);
    const memberById = new Map(members.map((m) => [m.id, m.name]));

    const tasks = memberIds.length
      ? await this.prisma.task.findMany({
          where: {
            workspaceId: actingUser.workspaceId,
            assignees: { some: { userId: { in: memberIds } } },
            status: TaskStatus.BLOCKED,
          },
          select: {
            title: true,
            assignees: { select: { userId: true } },
            blockedAt: true,
            blockedReason: true,
          },
          orderBy: { blockedAt: 'asc' },
        })
      : [];

    return tasks.map((t) => ({
      title: t.title,
      assignee: namesFor(t.assignees, memberById),
      blockedForDays: t.blockedAt ? Math.round(diffDays(new Date(), t.blockedAt)) : null,
      reason: t.blockedReason,
    }));
  }

  private async getOverdueTasks(actingUser: { id: string; role: Role; workspaceId: string }) {
    const members = await this.usersService.findVisibleForManager(actingUser);
    const memberIds = members.map((m) => m.id);
    const memberById = new Map(members.map((m) => [m.id, m.name]));
    const now = new Date();

    const tasks = memberIds.length
      ? await this.prisma.task.findMany({
          where: {
            workspaceId: actingUser.workspaceId,
            assignees: { some: { userId: { in: memberIds } } },
            status: { not: TaskStatus.DONE },
            dueDate: { lt: now },
          },
          select: {
            title: true,
            assignees: { select: { userId: true } },
            dueDate: true,
            priority: true,
          },
          orderBy: { dueDate: 'asc' },
        })
      : [];

    return tasks.map((t) => ({
      title: t.title,
      assignee: namesFor(t.assignees, memberById),
      priority: t.priority,
      daysOverdue: t.dueDate ? Math.round(diffDays(now, t.dueDate)) : null,
    }));
  }

  private async getCompletedTasks(
    fromDateStr: string,
    toDateStr: string,
    actingUser: { id: string; role: Role; workspaceId: string },
  ) {
    if (!fromDateStr || !toDateStr) {
      return { error: 'from_date and to_date are required' };
    }
    const members = await this.usersService.findVisibleForManager(actingUser);
    const memberIds = members.map((m) => m.id);
    const memberById = new Map(members.map((m) => [m.id, m.name]));

    const [y1, m1, d1] = fromDateStr.slice(0, 10).split('-').map(Number);
    const [y2, m2, d2] = toDateStr.slice(0, 10).split('-').map(Number);
    const from = new Date(y1, m1 - 1, d1);
    const to = new Date(y2, m2 - 1, d2 + 1); // inclusive end date

    const tasks = memberIds.length
      ? await this.prisma.task.findMany({
          where: {
            workspaceId: actingUser.workspaceId,
            assignees: { some: { userId: { in: memberIds } } },
            status: TaskStatus.DONE,
            updatedAt: { gte: from, lt: to },
          },
          select: {
            title: true,
            assignees: { select: { userId: true } },
            updatedAt: true,
          },
          orderBy: { updatedAt: 'desc' },
        })
      : [];

    return {
      count: tasks.length,
      tasks: tasks.map((t) => ({
        title: t.title,
        assignee: namesFor(t.assignees, memberById),
        completedOn: formatLocalDate(t.updatedAt),
      })),
    };
  }

  private listProjects(workspaceId: string) {
    return this.prisma.project.findMany({
      where: { workspaceId },
      select: { id: true, name: true, status: true },
      orderBy: { name: 'asc' },
    });
  }

  private async getProjectHealthByName(projectName: string, workspaceId: string) {
    if (!projectName.trim()) {
      return { error: 'project_name is required' };
    }
    const needle = projectName.trim().toLowerCase();
    const projects = await this.prisma.project.findMany({
      where: { workspaceId },
      select: { id: true, name: true },
    });

    const exact = projects.filter((p) => p.name.trim().toLowerCase() === needle);
    const partial = projects.filter((p) => {
      const name = p.name.trim().toLowerCase();
      return name.includes(needle) || needle.includes(name);
    });
    const matches = exact.length === 1 ? exact : partial;

    if (matches.length === 0) {
      return {
        error: `No project found matching "${projectName}". Available projects: ${projects.map((p) => p.name).join(', ') || '(none)'}`,
      };
    }
    if (matches.length > 1) {
      return {
        error: `Multiple projects match "${projectName}": ${matches.map((p) => p.name).join(', ')} — ask the user which one they mean.`,
      };
    }

    const health = await this.projectsService.getHealth(matches[0].id, workspaceId);
    return { project: matches[0].name, ...health };
  }
}
