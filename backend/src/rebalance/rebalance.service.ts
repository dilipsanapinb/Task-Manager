import { Injectable } from '@nestjs/common';
import { Priority, Role, TaskStatus } from '@prisma/client';
import { PrismaService } from '../prisma/prisma.service';
import { DashboardService } from '../dashboard/dashboard.service';
import { AiProviderService } from '../ai/ai-provider.service';
import { formatLocalDate } from '../common/date-utils';

// Minimum workloadScore gap between the most- and least-loaded member before
// a rebalance is worth suggesting at all — avoids nagging over noise.
const IMBALANCE_THRESHOLD = 3;

interface RebalancePick {
  task_id: string;
  reason: string;
}

export type RebalanceSuggestion =
  | { balanced: true; message: string }
  | {
      balanced: false;
      fromUser: { id: string; name: string; workloadScore: number };
      toUser: { id: string; name: string; workloadScore: number };
      suggestedTask: { id: string; title: string; priority: Priority } | null;
      reason: string;
    };

@Injectable()
export class RebalanceService {
  constructor(
    private prisma: PrismaService,
    private dashboardService: DashboardService,
    private aiProviderService: AiProviderService,
  ) {}

  async getSuggestion(actingUser: { id: string; role: Role; workspaceId: string }): Promise<RebalanceSuggestion> {
    const { members } = await this.dashboardService.getAdminDashboard(actingUser);
    const withActiveWork = members.filter((m) => m.activeCount > 0);

    if (withActiveWork.length < 2) {
      return {
        balanced: true,
        message: 'Not enough active work spread across the team to suggest a rebalance.',
      };
    }

    const sorted = [...withActiveWork].sort((a, b) => b.workloadScore - a.workloadScore);
    const mostLoaded = sorted[0];
    const leastLoaded = sorted[sorted.length - 1];

    if (mostLoaded.workloadScore - leastLoaded.workloadScore < IMBALANCE_THRESHOLD) {
      return {
        balanced: true,
        message: 'Workload looks reasonably balanced across the team right now.',
      };
    }

    const candidateTasks = await this.prisma.task.findMany({
      where: {
        workspaceId: actingUser.workspaceId,
        assignees: { some: { userId: mostLoaded.user.id } },
        status: { not: TaskStatus.DONE },
      },
      select: { id: true, title: true, priority: true, dueDate: true },
    });

    if (candidateTasks.length === 0) {
      return {
        balanced: true,
        message: `${mostLoaded.user.name} has the highest workload score but no movable active tasks.`,
      };
    }

    const systemPrompt = `You are helping a team lead rebalance workload. You will be given an overloaded person, an underloaded person, and the overloaded person's real active tasks (with real ids). Pick exactly ONE task id from the list that would be reasonable to move to the underloaded person — prefer a task that is not yet in progress and not the highest priority one, if such an option exists, since moving started or critical work is more disruptive. Respond with ONLY this JSON: {"task_id": "<one of the given ids>", "reason": "<one sentence explaining the pick>"}. You MUST use an id exactly as given, never invent one.`;

    const userPrompt = `Overloaded: ${mostLoaded.user.name} (workload score ${mostLoaded.workloadScore}, ${mostLoaded.activeCount} active tasks)
Underloaded: ${leastLoaded.user.name} (workload score ${leastLoaded.workloadScore}, ${leastLoaded.activeCount} active tasks)

${mostLoaded.user.name}'s movable active tasks:
${candidateTasks.map((t) => `- id: ${t.id} | "${t.title}" | priority ${t.priority}${t.dueDate ? ` | due ${formatLocalDate(t.dueDate)}` : ''}`).join('\n')}`;

    const pick = await this.aiProviderService.completeJson<RebalancePick>(systemPrompt, userPrompt);
    const chosenTask = candidateTasks.find((t) => t.id === pick.task_id) ?? candidateTasks[0];

    return {
      balanced: false,
      fromUser: {
        id: mostLoaded.user.id,
        name: mostLoaded.user.name,
        workloadScore: mostLoaded.workloadScore,
      },
      toUser: {
        id: leastLoaded.user.id,
        name: leastLoaded.user.name,
        workloadScore: leastLoaded.workloadScore,
      },
      suggestedTask: {
        id: chosenTask.id,
        title: chosenTask.title,
        priority: chosenTask.priority,
      },
      reason: pick.reason,
    };
  }
}
