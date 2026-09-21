import {
  ForbiddenException,
  Injectable,
  NotFoundException,
} from '@nestjs/common';
import { Prisma, Project, Role, TaskStatus } from '@prisma/client';
import { PrismaService } from '../prisma/prisma.service';
import { AuthUser } from '../common/decorators/current-user.decorator';
import { AiProviderService } from '../ai/ai-provider.service';
import { round2 } from '../common/math-utils';
import { CreateProjectDto } from './dto/create-project.dto';
import { UpdateProjectDto } from './dto/update-project.dto';
import { AddProjectMemberDto } from './dto/add-project-member.dto';

const STALE_TASK_DAYS = 5;
type VelocityTrend = 'RISING' | 'FLAT' | 'DECLINING' | 'UNKNOWN';
type HealthStatus = 'ON_TRACK' | 'AT_RISK' | 'OFF_TRACK';

const PUBLIC_USER_SELECT = {
  id: true,
  email: true,
  name: true,
  role: true,
  avatarUrl: true,
  isActive: true,
} as const;

const TEAM_MINIMAL_SELECT = {
  id: true,
  name: true,
  description: true,
  leadId: true,
} as const;

const PROJECT_LIST_INCLUDE = {
  owner: { select: PUBLIC_USER_SELECT },
  team: { select: TEAM_MINIMAL_SELECT },
} satisfies Prisma.ProjectInclude;

const PROJECT_DETAIL_INCLUDE = {
  owner: { select: PUBLIC_USER_SELECT },
  team: { select: TEAM_MINIMAL_SELECT },
  members: {
    include: { user: { select: PUBLIC_USER_SELECT } },
  },
} satisfies Prisma.ProjectInclude;

const EMPTY_TASK_COUNTS: Record<TaskStatus, number> = {
  BACKLOG: 0,
  TODO: 0,
  RESEARCH: 0,
  IN_PROGRESS: 0,
  BLOCKED: 0,
  REVIEW: 0,
  TESTING: 0,
  DONE: 0,
};

@Injectable()
export class ProjectsService {
  constructor(
    private prisma: PrismaService,
    private aiProviderService: AiProviderService,
  ) {}

  create(dto: CreateProjectDto, ownerId: string, workspaceId: string) {
    return this.prisma.project.create({
      data: {
        name: dto.name,
        description: dto.description,
        teamId: dto.teamId,
        status: dto.status,
        priority: dto.priority,
        startDate: dto.startDate ? new Date(dto.startDate) : undefined,
        dueDate: dto.dueDate ? new Date(dto.dueDate) : undefined,
        ownerId,
        workspaceId,
      },
      include: PROJECT_LIST_INCLUDE,
    });
  }

  findAll(actingUser: { id: string; role: Role; workspaceId: string }, teamId?: string) {
    const teamFilter: Prisma.ProjectWhereInput = teamId ? { teamId } : {};
    const visibility: Prisma.ProjectWhereInput =
      actingUser.role === Role.ADMIN
        ? {}
        : {
            OR: [
              { ownerId: actingUser.id },
              { members: { some: { userId: actingUser.id } } },
              { team: { leadId: actingUser.id } },
              { team: { members: { some: { userId: actingUser.id } } } },
            ],
          };

    return this.prisma.project.findMany({
      // Workspace isolation is the outermost filter, ANDed with visibility.
      where: { workspaceId: actingUser.workspaceId, ...teamFilter, ...visibility },
      include: PROJECT_LIST_INCLUDE,
      orderBy: { createdAt: 'desc' },
    });
  }

  async findOne(id: string, actingUser: { id: string; role: Role; workspaceId: string }) {
    const project = await this.prisma.project.findUnique({
      where: { id },
      include: PROJECT_DETAIL_INCLUDE,
    });
    if (!project || project.workspaceId !== actingUser.workspaceId) {
      throw new NotFoundException('Project not found');
    }
    if (actingUser.role !== Role.ADMIN) {
      const isOwner = project.ownerId === actingUser.id;
      const isProjectMember = project.members.some((m) => m.userId === actingUser.id);
      const isTeamLead = project.team?.leadId === actingUser.id;
      const isTeamMember = project.teamId
        ? !!(await this.prisma.teamMember.findUnique({
            where: { teamId_userId: { teamId: project.teamId, userId: actingUser.id } },
          }))
        : false;
      if (!isOwner && !isProjectMember && !isTeamLead && !isTeamMember) {
        throw new ForbiddenException('You do not have access to this project');
      }
    }
    const taskCounts = await this.getTaskCounts(id);
    return { ...project, taskCounts };
  }

  /**
   * Deterministic 0-100 score from real signals (overdue %, blocked %,
   * stale %, velocity trend) — no AI call. Split out from getHealth() so
   * it can be computed cheaply (no AI cost) once a day per project for
   * health-trend snapshots, and reused unchanged by getHealth() itself.
   */
  async computeHealthScore(id: string) {
    const now = new Date();
    const staleThreshold = new Date(now.getTime() - STALE_TASK_DAYS * 24 * 60 * 60 * 1000);

    const tasks = await this.prisma.task.findMany({
      where: { projectId: id },
      select: { id: true, status: true, dueDate: true, updatedAt: true },
    });
    const activeTasks = tasks.filter((t) => t.status !== TaskStatus.DONE);

    if (activeTasks.length === 0) {
      return {
        score: 100,
        status: 'ON_TRACK' as HealthStatus,
        signals: {
          overduePct: 0,
          blockedPct: 0,
          stalePct: 0,
          overdueNoActivityPct: 0,
          velocityTrend: 'UNKNOWN' as VelocityTrend,
          activeTaskCount: 0,
        },
      };
    }

    const overdueTasks = activeTasks.filter((t) => t.dueDate && t.dueDate < now);
    const blockedTasks = activeTasks.filter((t) => t.status === TaskStatus.BLOCKED);
    const staleTasks = activeTasks.filter((t) => t.updatedAt <= staleThreshold);
    const overdueNoActivityTasks = overdueTasks.filter((t) => t.updatedAt <= staleThreshold);

    const overduePct = overdueTasks.length / activeTasks.length;
    const blockedPct = blockedTasks.length / activeTasks.length;
    const stalePct = staleTasks.length / activeTasks.length;
    const overdueNoActivityPct = overdueNoActivityTasks.length / activeTasks.length;

    const velocityTrend = await this.getProjectVelocityTrend(id);

    let score = 100;
    score -= overduePct * 40;
    score -= blockedPct * 30;
    score -= stalePct * 20;
    if (velocityTrend === 'DECLINING') score -= 10;
    score = Math.max(0, Math.min(100, Math.round(score)));

    const status: HealthStatus = score >= 70 ? 'ON_TRACK' : score >= 40 ? 'AT_RISK' : 'OFF_TRACK';

    const signals = {
      overduePct: round2(overduePct * 100)!,
      blockedPct: round2(blockedPct * 100)!,
      stalePct: round2(stalePct * 100)!,
      overdueNoActivityPct: round2(overdueNoActivityPct * 100)!,
      velocityTrend,
      activeTaskCount: activeTasks.length,
    };

    return { score, status, signals };
  }

  /**
   * Deterministic score/status/signals plus one AI verdict sentence on top
   * — the AI only explains the numbers already computed above, it never
   * invents or adjusts the score itself.
   */
  async getHealth(id: string, workspaceId: string) {
    await this.getProjectOrThrow(id, workspaceId);
    const { score, status, signals } = await this.computeHealthScore(id);

    // Every on-demand health check also contributes a trend data point —
    // no extra cost since the score is already computed above.
    this.recordHealthSnapshot(id, score, status).catch(() => undefined);

    if (signals.activeTaskCount === 0) {
      return { score, status, signals, verdict: 'No active tasks to assess.' };
    }

    const systemPrompt = `You are writing a one-line health verdict for a team lead. A deterministic health score and status have already been computed from real signals — you must NOT recalculate, second-guess, or contradict them. Write exactly one sentence in the form "<status in plain English> — because <reason(s)>", citing only the signals given (skip any signal that is 0%). Be concise and factual.`;
    const userPrompt = `Score: ${score}/100
Status: ${status}
Signals:
- ${signals.overduePct}% of active tasks overdue
- ${signals.blockedPct}% blocked
- ${signals.stalePct}% stalled (no activity in ${STALE_TASK_DAYS}+ days)
- ${signals.overdueNoActivityPct}% overdue with no recent activity
- Velocity trend: ${signals.velocityTrend}
- ${signals.activeTaskCount} active tasks total`;

    const verdict = await this.aiProviderService.complete(systemPrompt, userPrompt);

    return { score, status, signals, verdict };
  }

  /**
   * Inserts one health-score data point for trend tracking. Called both as
   * a side effect of an on-demand getHealth() check and from the daily
   * digest cron looping over every ACTIVE project.
   */
  async recordHealthSnapshot(id: string, score?: number, status?: HealthStatus) {
    let resolvedScore = score;
    let resolvedStatus = status;
    if (resolvedScore === undefined || resolvedStatus === undefined) {
      const computed = await this.computeHealthScore(id);
      resolvedScore = computed.score;
      resolvedStatus = computed.status;
    }
    await this.prisma.projectHealthSnapshot.create({
      data: { projectId: id, score: resolvedScore, status: resolvedStatus },
    });
  }

  /**
   * Last ~14 snapshots plus a declining flag comparing the latest score to
   * the closest snapshot at least 7 days old — surfaces risk by trend
   * instead of only when someone happens to click "Check health".
   */
  async getHealthTrend(id: string, workspaceId: string) {
    await this.getProjectOrThrow(id, workspaceId);

    const snapshots = await this.prisma.projectHealthSnapshot.findMany({
      where: { projectId: id },
      orderBy: { createdAt: 'desc' },
      take: 14,
      select: { score: true, status: true, createdAt: true },
    });
    const points = snapshots
      .slice()
      .reverse()
      .map((s) => ({ date: s.createdAt.toISOString(), score: s.score, status: s.status }));

    if (points.length < 2) {
      return { points, declining: false, delta: 0 };
    }

    const latest = points[points.length - 1];
    const sevenDaysAgo = new Date(Date.now() - 7 * 24 * 60 * 60 * 1000);
    const weekAgoPoint =
      points.filter((p) => new Date(p.date) <= sevenDaysAgo).pop() ?? points[0];

    const delta = latest.score - weekAgoPoint.score;
    const declining = latest.score <= weekAgoPoint.score - 15;

    return { points, declining, delta };
  }

  private async getProjectVelocityTrend(projectId: string): Promise<VelocityTrend> {
    const now = new Date();
    const fourWeeksAgo = new Date(now.getTime() - 28 * 24 * 60 * 60 * 1000);
    const twoWeeksAgo = new Date(now.getTime() - 14 * 24 * 60 * 60 * 1000);

    const doneTasks = await this.prisma.task.findMany({
      where: { projectId, status: TaskStatus.DONE },
      select: { id: true },
    });
    const taskIds = doneTasks.map((t) => t.id);
    const doneActivities = taskIds.length
      ? await this.prisma.taskActivity.findMany({
          where: {
            taskId: { in: taskIds },
            field: 'status',
            newValue: TaskStatus.DONE,
            createdAt: { gte: fourWeeksAgo },
          },
          select: { taskId: true, createdAt: true },
          orderBy: { createdAt: 'asc' },
        })
      : [];

    const doneAtByTask = new Map<string, Date>();
    for (const activity of doneActivities) {
      doneAtByTask.set(activity.taskId, activity.createdAt); // latest wins
    }

    const doneAts = Array.from(doneAtByTask.values());
    const recent = doneAts.filter((d) => d >= twoWeeksAgo).length;
    const prior = doneAts.filter((d) => d < twoWeeksAgo).length;

    if (recent === 0 && prior === 0) return 'UNKNOWN';
    if (recent > prior) return 'RISING';
    if (recent < prior) return 'DECLINING';
    return 'FLAT';
  }

  private async getTaskCounts(
    projectId: string,
  ): Promise<Record<TaskStatus, number>> {
    const grouped = await this.prisma.task.groupBy({
      by: ['status'],
      where: { projectId },
      _count: { _all: true },
    });
    const counts: Record<TaskStatus, number> = { ...EMPTY_TASK_COUNTS };
    for (const row of grouped) {
      counts[row.status] = row._count._all;
    }
    return counts;
  }

  private async getProjectOrThrow(id: string, workspaceId: string): Promise<Project> {
    const project = await this.prisma.project.findUnique({ where: { id } });
    if (!project || project.workspaceId !== workspaceId) {
      throw new NotFoundException('Project not found');
    }
    return project;
  }

  private async assertCanManage(project: Project, user: AuthUser) {
    if (user.role === Role.ADMIN) return;
    if (project.ownerId === user.id) return;
    if (user.role === Role.TEAM_LEAD && project.teamId) {
      const team = await this.prisma.team.findUnique({
        where: { id: project.teamId },
      });
      if (team && team.leadId === user.id) return;
    }
    throw new ForbiddenException(
      'You do not have permission to manage this project',
    );
  }

  async update(id: string, dto: UpdateProjectDto, user: AuthUser) {
    const project = await this.getProjectOrThrow(id, user.workspaceId);
    await this.assertCanManage(project, user);
    return this.prisma.project.update({
      where: { id },
      data: {
        name: dto.name,
        description: dto.description,
        teamId: dto.teamId,
        status: dto.status,
        priority: dto.priority,
        startDate: dto.startDate ? new Date(dto.startDate) : undefined,
        dueDate: dto.dueDate ? new Date(dto.dueDate) : undefined,
        progress: dto.progress,
      },
      include: PROJECT_DETAIL_INCLUDE,
    });
  }

  async addMember(id: string, dto: AddProjectMemberDto, user: AuthUser) {
    const project = await this.getProjectOrThrow(id, user.workspaceId);
    await this.assertCanManage(project, user);

    const existing = await this.prisma.projectMember.findUnique({
      where: { projectId_userId: { projectId: id, userId: dto.userId } },
    });
    if (!existing) {
      await this.prisma.projectMember.create({
        data: { projectId: id, userId: dto.userId },
      });
    }

    return this.findOne(id, { id: user.id, role: user.role as Role, workspaceId: user.workspaceId });
  }

  async removeMember(id: string, userId: string, user: AuthUser) {
    const project = await this.getProjectOrThrow(id, user.workspaceId);
    await this.assertCanManage(project, user);

    await this.prisma.projectMember.deleteMany({
      where: { projectId: id, userId },
    });

    return this.findOne(id, { id: user.id, role: user.role as Role, workspaceId: user.workspaceId });
  }
}
