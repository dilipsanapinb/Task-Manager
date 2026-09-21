import { Controller, Get, UseGuards } from '@nestjs/common';
import { Role } from '@prisma/client';
import { JwtAuthGuard } from '../common/guards/jwt-auth.guard';
import { RolesGuard } from '../common/guards/roles.guard';
import { Roles } from '../common/decorators/roles.decorator';
import { CurrentUser } from '../common/decorators/current-user.decorator';
import type { AuthUser } from '../common/decorators/current-user.decorator';
import { DecisionQueueService } from './decision-queue.service';

@Controller('decision-queue')
@UseGuards(JwtAuthGuard, RolesGuard)
@Roles(Role.ADMIN, Role.TEAM_LEAD)
export class DecisionQueueController {
  constructor(private decisionQueueService: DecisionQueueService) {}

  @Get()
  async getQueue(@CurrentUser() user: AuthUser) {
    const items = await this.decisionQueueService.getQueue({
      id: user.id,
      role: user.role as Role,
      workspaceId: user.workspaceId,
    });
    return { items };
  }
}
