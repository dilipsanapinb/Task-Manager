import { Injectable, Logger } from '@nestjs/common';
import { Cron, CronExpression } from '@nestjs/schedule';
import { NotificationType, SeniorityLevel, TaskStatus } from '@prisma/client';
import { PrismaService } from '../prisma/prisma.service';
import { NotificationsService } from './notifications.service';

const STALE_BLOCKER_HOURS = 48;
const NUDGE_BLOCKED_HOURS = 20;
const NUDGE_STALE_DAYS = 3;
// A nudge went to the assignee first (see below) — these give them a window
// to respond before their manager is told. Stale delay lands on 5 total
// days, matching the briefing's own existing "5+ days = stalled" threshold.
const ESCALATION_DELAY_AFTER_NUDGE_HOURS = 24; // blocked: nudge at 20h -> escalate at 44h
const ESCALATION_DELAY_AFTER_NUDGE_DAYS = 2; // stale: nudge at 3d -> escalate at 5d
const ESCALATION_SENIORITIES: SeniorityLevel[] = [SeniorityLevel.INTERN, SeniorityLevel.JUNIOR];
const ACTIVE_STATUSES: TaskStatus[] = [
  TaskStatus.TODO,
  TaskStatus.RESEARCH,
  TaskStatus.IN_PROGRESS,
  TaskStatus.REVIEW,
  TaskStatus.TESTING,
];

/**
 * Periodically surfaces conditions no single task event can catch: a
 * blocker that's been open too long, a task that just crossed its due date,
 * and — earlier and gentler than either of those — a quiet nudge to the
 * assignee before a manager ever needs to notice and chase it manually.
 * Dedup is "does a notification of this type already exist for this task,
 * created at/after the episode start (blockedAt / dueDate / updatedAt)?" —
 * cheap, no separate tracking table, and correctly re-fires if the episode
 * recurs (task blocked again, due date moves, task goes quiet again).
 */
@Injectable()
export class NotificationsCronService {
  private readonly logger = new Logger(NotificationsCronService.name);

  constructor(
    private prisma: PrismaService,
    private notificationsService: NotificationsService,
  ) {}

  @Cron(CronExpression.EVERY_30_MINUTES)
  async checkStaleBlockersAndOverdueTasks() {
    await this.checkStaleBlockers();
    await this.checkOverdueTasks();
    await this.checkNudgeCandidates();
    await this.checkEscalations();
  }

  private async checkStaleBlockers() {
    const staleThreshold = new Date();
    staleThreshold.setHours(staleThreshold.getHours() - STALE_BLOCKER_HOURS);

    const staleBlocked = await this.prisma.task.findMany({
      where: { status: TaskStatus.BLOCKED, blockedAt: { lte: staleThreshold } },
      select: {
        id: true,
        title: true,
        blockedAt: true,
        blockedReason: true,
        assignees: { select: { userId: true } },
        creatorId: true,
      },
    });

    for (const task of staleBlocked) {
      if (!task.blockedAt) continue;
      const alreadyNotified = await this.prisma.notification.findFirst({
        where: {
          relatedTaskId: task.id,
          type: NotificationType.BLOCKER_STALE,
          createdAt: { gte: task.blockedAt },
        },
      });
      if (alreadyNotified) continue;

      const hoursBlocked = Math.floor(
        (Date.now() - task.blockedAt.getTime()) / (1000 * 60 * 60),
      );
      const message = `"${task.title}" has been blocked for ${hoursBlocked}h${task.blockedReason ? ` — ${task.blockedReason}` : ''}`;

      const recipients = new Set(
        [...task.assignees.map((a) => a.userId), task.creatorId].filter(Boolean) as string[],
      );
      for (const userId of recipients) {
        await this.notificationsService.create(
          userId,
          NotificationType.BLOCKER_STALE,
          message,
          task.id,
        );
      }
      this.logger.log(`Stale blocker notification: task ${task.id} (${hoursBlocked}h)`);
    }
  }

  private async checkOverdueTasks() {
    const now = new Date();

    const overdue = await this.prisma.task.findMany({
      where: {
        status: { not: TaskStatus.DONE },
        dueDate: { lt: now },
        assignees: { some: {} },
      },
      select: {
        id: true,
        title: true,
        dueDate: true,
        assignees: { select: { userId: true } },
      },
    });

    for (const task of overdue) {
      if (!task.dueDate) continue;
      const alreadyNotified = await this.prisma.notification.findFirst({
        where: {
          relatedTaskId: task.id,
          type: NotificationType.TASK_OVERDUE,
          createdAt: { gte: task.dueDate },
        },
      });
      if (alreadyNotified) continue;

      for (const { userId } of task.assignees) {
        await this.notificationsService.create(
          userId,
          NotificationType.TASK_OVERDUE,
          `"${task.title}" is now overdue`,
          task.id,
        );
      }
      this.logger.log(`Overdue notification: task ${task.id}`);
    }
  }

  /**
   * Assignee-only nudges — deliberately earlier/gentler than the escalation
   * notifications above, so most stalling work resolves itself before a
   * manager ever needs to step in.
   */
  private async checkNudgeCandidates() {
    await this.checkBlockedNudges();
    await this.checkStaleTaskNudges();
  }

  private async checkBlockedNudges() {
    const nudgeThreshold = new Date();
    nudgeThreshold.setHours(nudgeThreshold.getHours() - NUDGE_BLOCKED_HOURS);

    const blocked = await this.prisma.task.findMany({
      where: {
        status: TaskStatus.BLOCKED,
        blockedAt: { lte: nudgeThreshold },
        assignees: { some: {} },
      },
      select: {
        id: true,
        title: true,
        blockedAt: true,
        assignees: { select: { userId: true } },
      },
    });

    for (const task of blocked) {
      if (!task.blockedAt) continue;
      const alreadyNudged = await this.prisma.notification.findFirst({
        where: {
          relatedTaskId: task.id,
          type: NotificationType.NUDGE,
          createdAt: { gte: task.blockedAt },
        },
      });
      if (alreadyNudged) continue;

      for (const { userId } of task.assignees) {
        await this.notificationsService.create(
          userId,
          NotificationType.NUDGE,
          `Still blocked on "${task.title}"? Let your team know if you need help.`,
          task.id,
        );
      }
      this.logger.log(`Blocked-task nudge: task ${task.id}`);
    }
  }

  private async checkStaleTaskNudges() {
    const nudgeThreshold = new Date();
    nudgeThreshold.setDate(nudgeThreshold.getDate() - NUDGE_STALE_DAYS);

    const stale = await this.prisma.task.findMany({
      where: {
        status: { in: ACTIVE_STATUSES },
        updatedAt: { lte: nudgeThreshold },
        assignees: { some: {} },
      },
      select: {
        id: true,
        title: true,
        updatedAt: true,
        assignees: { select: { userId: true } },
      },
    });

    for (const task of stale) {
      const alreadyNudged = await this.prisma.notification.findFirst({
        where: {
          relatedTaskId: task.id,
          type: NotificationType.NUDGE,
          createdAt: { gte: task.updatedAt },
        },
      });
      if (alreadyNudged) continue;

      for (const { userId } of task.assignees) {
        await this.notificationsService.create(
          userId,
          NotificationType.NUDGE,
          `No update on "${task.title}" in ${NUDGE_STALE_DAYS} days — anything blocking you?`,
          task.id,
        );
      }
      this.logger.log(`Stale-task nudge: task ${task.id}`);
    }
  }

  /**
   * A second, later rung specifically for interns/juniors (see file-level
   * scope note in the plan this was built from): if the assignee-facing
   * nudge above didn't lead to any real activity, tell their manager.
   * Deliberately not applied to everyone with a manager set — this is about
   * catching someone less experienced quietly stuck, not general-purpose
   * surveillance of anyone with a reporting line.
   */
  private async checkEscalations() {
    await this.checkBlockedEscalations();
    await this.checkStaleTaskEscalations();
  }

  private async checkBlockedEscalations() {
    const threshold = new Date();
    threshold.setHours(
      threshold.getHours() - (NUDGE_BLOCKED_HOURS + ESCALATION_DELAY_AFTER_NUDGE_HOURS),
    );

    const blocked = await this.prisma.task.findMany({
      where: {
        status: TaskStatus.BLOCKED,
        blockedAt: { lte: threshold },
        assignees: {
          some: { user: { seniority: { in: ESCALATION_SENIORITIES }, managerId: { not: null } } },
        },
      },
      select: {
        id: true,
        title: true,
        blockedAt: true,
        assignees: {
          select: { user: { select: { id: true, name: true, seniority: true, managerId: true } } },
        },
      },
    });

    for (const task of blocked) {
      if (!task.blockedAt) continue;
      const atRisk = task.assignees
        .map((a) => a.user)
        .filter((u) => ESCALATION_SENIORITIES.includes(u.seniority as SeniorityLevel) && u.managerId);
      if (atRisk.length === 0) continue;
      const alreadyEscalated = await this.prisma.notification.findFirst({
        where: {
          relatedTaskId: task.id,
          type: NotificationType.ESCALATED,
          createdAt: { gte: task.blockedAt },
        },
      });
      if (alreadyEscalated) continue;

      for (const assignee of atRisk) {
        await this.notificationsService.create(
          assignee.managerId as string,
          NotificationType.ESCALATED,
          `${assignee.name} may need help — "${task.title}" has been blocked for over ${
            NUDGE_BLOCKED_HOURS + ESCALATION_DELAY_AFTER_NUDGE_HOURS
          }h with no update since the nudge.`,
          task.id,
        );
      }
      this.logger.log(`Escalated blocked task to manager: task ${task.id}`);
    }
  }

  private async checkStaleTaskEscalations() {
    const threshold = new Date();
    threshold.setDate(
      threshold.getDate() - (NUDGE_STALE_DAYS + ESCALATION_DELAY_AFTER_NUDGE_DAYS),
    );

    const stale = await this.prisma.task.findMany({
      where: {
        status: { in: ACTIVE_STATUSES },
        updatedAt: { lte: threshold },
        assignees: {
          some: { user: { seniority: { in: ESCALATION_SENIORITIES }, managerId: { not: null } } },
        },
      },
      select: {
        id: true,
        title: true,
        updatedAt: true,
        assignees: {
          select: { user: { select: { id: true, name: true, seniority: true, managerId: true } } },
        },
      },
    });

    for (const task of stale) {
      const atRisk = task.assignees
        .map((a) => a.user)
        .filter((u) => ESCALATION_SENIORITIES.includes(u.seniority as SeniorityLevel) && u.managerId);
      if (atRisk.length === 0) continue;
      const alreadyEscalated = await this.prisma.notification.findFirst({
        where: {
          relatedTaskId: task.id,
          type: NotificationType.ESCALATED,
          createdAt: { gte: task.updatedAt },
        },
      });
      if (alreadyEscalated) continue;

      for (const assignee of atRisk) {
        await this.notificationsService.create(
          assignee.managerId as string,
          NotificationType.ESCALATED,
          `${assignee.name} may need help — no update on "${task.title}" in ${
            NUDGE_STALE_DAYS + ESCALATION_DELAY_AFTER_NUDGE_DAYS
          } days.`,
          task.id,
        );
      }
      this.logger.log(`Escalated stale task to manager: task ${task.id}`);
    }
  }
}
