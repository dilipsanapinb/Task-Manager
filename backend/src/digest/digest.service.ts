import { Injectable } from '@nestjs/common';
import { Role } from '@prisma/client';
import { PrismaService } from '../prisma/prisma.service';
import { BriefingService } from '../briefing/briefing.service';
import { parseLocalDate } from '../common/date-utils';

@Injectable()
export class DigestService {
  constructor(
    private prisma: PrismaService,
    private briefingService: BriefingService,
  ) {}

  /**
   * Returns today's pre-generated digest if the cron already ran, otherwise
   * self-heals by generating it live (server restarted before the cron
   * fired, or it's a brand new day) — a manager never hits a "not generated
   * yet" dead end. `force` always regenerates.
   */
  async getToday(
    actingUser: { id: string; role: Role; workspaceId: string },
    homeWorkspaceId: string,
    force = false,
  ) {
    const today = parseLocalDate();

    // The stored (pre-generated) digest belongs to the user's HOME workspace
    // — that's what the cron generates. When an admin is viewing a DIFFERENT
    // workspace via the switcher, generate a fresh digest for that workspace
    // and never read or overwrite the cached home one.
    if (actingUser.workspaceId !== homeWorkspaceId) {
      return this.briefingService.generate(actingUser);
    }

    if (!force) {
      const existing = await this.prisma.digest.findUnique({
        where: { userId_date: { userId: actingUser.id, date: today } },
      });
      if (existing) {
        return {
          generatedAt: existing.createdAt.toISOString(),
          briefing: existing.narrative,
          signals: existing.signals,
        };
      }
    }

    return this.generateAndStore(actingUser, today);
  }

  async generateAndStore(actingUser: { id: string; role: Role; workspaceId: string }, date: Date) {
    const result = await this.briefingService.generate(actingUser);
    await this.prisma.digest.upsert({
      where: { userId_date: { userId: actingUser.id, date } },
      create: {
        userId: actingUser.id,
        date,
        narrative: result.briefing,
        signals: result.signals,
      },
      update: { narrative: result.briefing, signals: result.signals },
    });
    return result;
  }
}
