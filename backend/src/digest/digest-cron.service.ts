import { Injectable, Logger } from '@nestjs/common';
import { Cron } from '@nestjs/schedule';
import { NotificationType, ProjectStatus, Role } from '@prisma/client';
import { PrismaService } from '../prisma/prisma.service';
import { DigestService } from './digest.service';
import { NotificationsService } from '../notifications/notifications.service';
import { ProjectsService } from '../projects/projects.service';
import { parseLocalDate } from '../common/date-utils';

/**
 * Daily 7am run: pre-generates every manager's digest (so it's already
 * there when they open the app, not a manual "Generate" click) and records
 * one project-health snapshot per active project (so risk can be trended
 * even for projects nobody manually checks). Each unit of work is isolated
 * in its own try/catch so one failure (e.g. an AI error for one manager)
 * doesn't abort the run for everyone else.
 */
@Injectable()
export class DigestCronService {
  private readonly logger = new Logger(DigestCronService.name);

  constructor(
    private prisma: PrismaService,
    private digestService: DigestService,
    private notificationsService: NotificationsService,
    private projectsService: ProjectsService,
  ) {}

  @Cron('0 7 * * *')
  async runDailyDigest() {
    await this.generateDigests();
    await this.recordProjectHealthSnapshots();
  }

  private async generateDigests() {
    const managers = await this.prisma.user.findMany({
      where: { isActive: true, role: { in: [Role.ADMIN, Role.TEAM_LEAD] } },
      // workspaceId included so each manager's digest is generated for their
      // own (home) workspace.
      select: { id: true, role: true, workspaceId: true },
    });
    const today = parseLocalDate();

    for (const manager of managers) {
      try {
        await this.digestService.generateAndStore(manager, today);
        await this.notificationsService.create(
          manager.id,
          NotificationType.DIGEST_READY,
          "Your daily digest is ready",
        );
      } catch (error) {
        this.logger.error(
          `Digest generation failed for user ${manager.id}: ${(error as Error).message}`,
        );
      }
    }
  }

  private async recordProjectHealthSnapshots() {
    const activeProjects = await this.prisma.project.findMany({
      where: { status: ProjectStatus.ACTIVE },
      select: { id: true },
    });

    for (const project of activeProjects) {
      try {
        await this.projectsService.recordHealthSnapshot(project.id);
      } catch (error) {
        this.logger.error(
          `Health snapshot failed for project ${project.id}: ${(error as Error).message}`,
        );
      }
    }
  }
}
