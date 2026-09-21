import { Injectable } from '@nestjs/common';
import { ChangeApproval, Role, TaskStatus } from '@prisma/client';
import { PrismaService } from '../prisma/prisma.service';
import { UsersService } from '../users/users.service';
import { RebalanceService } from '../rebalance/rebalance.service';
import { ProjectsService } from '../projects/projects.service';

const STALE_BLOCKER_HOURS = 24;
// Matches NotificationsCronService's NUDGE_STALE_DAYS — a task only earns a
// spot in the queue once the automatic nudge has had a chance to work.
const OVERDUE_SILENT_DAYS = 3;
// The rebalance suggestion is the only AI-backed item in this queue. This
// endpoint auto-loads on every /admin visit (unlike the old manual "Get
// suggestion" button), so a slow/contended AI provider must not block the
// rest of the queue — timing out just omits the REBALANCE item for this load.
const REBALANCE_TIMEOUT_MS = 8_000;

export type DecisionQueueItem =
  | { type: 'REBALANCE'; fromUser: { id: string; name: string; workloadScore: number }; toUser: { id: string; name: string; workloadScore: number }; suggestedTask: { id: string; title: string; priority: string } | null; reason: string }
  | { type: 'PENDING_APPROVAL'; taskId: string; title: string; priority: string; filedBy: string; filedAt: string }
  | { type: 'STALE_BLOCKER'; taskId: string; title: string; assigneeName: string; blockedHours: number }
  | { type: 'DECLINING_PROJECT'; projectId: string; name: string; prevScore: number; currentScore: number }
  | { type: 'OVERDUE_STALE'; taskId: string; title: string; assigneeName: string; daysOverdue: number };

@Injectable()
export class DecisionQueueService {
  constructor(
    private prisma: PrismaService,
    private usersService: UsersService,
    private rebalanceService: RebalanceService,
    private projectsService: ProjectsService,
  ) {}

  async getQueue(actingUser: { id: string; role: Role; workspaceId: string }): Promise<DecisionQueueItem[]> {
    const items: DecisionQueueItem[] = [];

    const [rebalanceItem, approvalItems, taskItems, projectItems] = await Promise.all([
      this.getRebalanceItem(actingUser),
      this.getPendingApprovalItems(actingUser),
      this.getTaskItems(actingUser),
      this.getDecliningProjectItems(actingUser),
    ]);

    if (rebalanceItem) items.push(rebalanceItem);
    items.push(...approvalItems);
    items.push(...taskItems.staleBlockers);
    items.push(...projectItems);
    items.push(...taskItems.overdueStale);

    return items;
  }

  private async getRebalanceItem(actingUser: {
    id: string;
    role: Role;
    workspaceId: string;
  }): Promise<DecisionQueueItem | null> {
    const timeout = new Promise<'timeout'>((resolve) =>
      setTimeout(() => resolve('timeout'), REBALANCE_TIMEOUT_MS),
    );
    const suggestion = await Promise.race([this.rebalanceService.getSuggestion(actingUser), timeout]);
    if (suggestion === 'timeout' || suggestion.balanced) return null;
    return {
      type: 'REBALANCE',
      fromUser: suggestion.fromUser,
      toUser: suggestion.toUser,
      suggestedTask: suggestion.suggestedTask,
      reason: suggestion.reason,
    };
  }

  private async getPendingApprovalItems(actingUser: {
    id: string;
    role: Role;
    workspaceId: string;
  }): Promise<DecisionQueueItem[]> {
    // Only ADMIN can approve/reject change requests today — no point
    // showing a TEAM_LEAD an item they have no action for.
    if (actingUser.role !== Role.ADMIN) return [];

    const pending = await this.prisma.task.findMany({
      where: {
        workspaceId: actingUser.workspaceId,
        isChangeRequest: true,
        approvalStatus: ChangeApproval.PENDING,
      },
      select: {
        id: true,
        title: true,
        priority: true,
        createdAt: true,
        creator: { select: { name: true } },
      },
      orderBy: { createdAt: 'asc' },
    });

    return pending.map((t) => ({
      type: 'PENDING_APPROVAL' as const,
      taskId: t.id,
      title: t.title,
      priority: t.priority,
      filedBy: t.creator.name,
      filedAt: t.createdAt.toISOString(),
    }));
  }

  private async getTaskItems(actingUser: { id: string; role: Role; workspaceId: string }) {
    const members = await this.usersService.findVisibleForManager(actingUser);
    const memberIds = members.map((m) => m.id);
    const memberById = new Map(members.map((m) => [m.id, m]));
    const namesFor = (assignees: { userId: string }[]) => {
      const names = assignees
        .map((a) => memberById.get(a.userId)?.name)
        .filter((name): name is string => !!name);
      return names.length ? names.join(', ') : 'Unassigned';
    };

    const now = new Date();
    const staleBlockerThreshold = new Date(now.getTime() - STALE_BLOCKER_HOURS * 60 * 60 * 1000);
    const overdueSilentThreshold = new Date(
      now.getTime() - OVERDUE_SILENT_DAYS * 24 * 60 * 60 * 1000,
    );

    const tasks = await this.prisma.task.findMany({
      where: {
        workspaceId: actingUser.workspaceId,
        assignees: { some: { userId: { in: memberIds } } },
      },
      select: {
        id: true,
        title: true,
        status: true,
        dueDate: true,
        blockedAt: true,
        assignees: { select: { userId: true } },
        updatedAt: true,
      },
    });

    const staleBlockers: DecisionQueueItem[] = tasks
      .filter(
        (t) =>
          t.status === TaskStatus.BLOCKED &&
          t.blockedAt !== null &&
          t.blockedAt <= staleBlockerThreshold,
      )
      .map((t) => ({
        type: 'STALE_BLOCKER' as const,
        taskId: t.id,
        title: t.title,
        assigneeName: namesFor(t.assignees),
        blockedHours: Math.floor((now.getTime() - t.blockedAt!.getTime()) / (1000 * 60 * 60)),
      }));

    // Deliberately narrower than "all overdue" — only tasks that are also
    // past the auto-nudge window with no response, and not already covered
    // as a stale blocker, so the queue stays short and worth checking.
    const overdueStale: DecisionQueueItem[] = tasks
      .filter(
        (t) =>
          t.status !== TaskStatus.DONE &&
          t.status !== TaskStatus.BLOCKED &&
          t.dueDate !== null &&
          t.dueDate < now &&
          t.updatedAt <= overdueSilentThreshold,
      )
      .map((t) => ({
        type: 'OVERDUE_STALE' as const,
        taskId: t.id,
        title: t.title,
        assigneeName: namesFor(t.assignees),
        daysOverdue: Math.floor((now.getTime() - t.dueDate!.getTime()) / (1000 * 60 * 60 * 24)),
      }));

    return { staleBlockers, overdueStale };
  }

  private async getDecliningProjectItems(actingUser: {
    id: string;
    role: Role;
    workspaceId: string;
  }): Promise<DecisionQueueItem[]> {
    const projects = await this.prisma.project.findMany({
      where: {
        workspaceId: actingUser.workspaceId,
        status: 'ACTIVE',
        ...(actingUser.role === Role.ADMIN
          ? {}
          : {
              OR: [
                { ownerId: actingUser.id },
                { team: { leadId: actingUser.id } },
              ],
            }),
      },
      select: { id: true, name: true },
    });

    const items: DecisionQueueItem[] = [];
    for (const project of projects) {
      const trend = await this.projectsService.getHealthTrend(project.id, actingUser.workspaceId);
      if (!trend.declining) continue;
      const currentScore = trend.points[trend.points.length - 1].score;
      items.push({
        type: 'DECLINING_PROJECT',
        projectId: project.id,
        name: project.name,
        prevScore: currentScore - trend.delta,
        currentScore,
      });
    }
    return items;
  }
}
