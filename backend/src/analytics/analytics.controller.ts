import { Controller, Get, UseGuards } from '@nestjs/common';
import { Role } from '@prisma/client';
import { JwtAuthGuard } from '../common/guards/jwt-auth.guard';
import { RolesGuard } from '../common/guards/roles.guard';
import { Roles } from '../common/decorators/roles.decorator';
import {
  CurrentUser,
  type AuthUser,
} from '../common/decorators/current-user.decorator';
import { AnalyticsService } from './analytics.service';

@Controller('analytics')
@UseGuards(JwtAuthGuard, RolesGuard)
@Roles(Role.ADMIN, Role.TEAM_LEAD)
export class AnalyticsController {
  constructor(private analyticsService: AnalyticsService) {}

  @Get('cycle-time')
  getCycleTime(@CurrentUser() user: AuthUser) {
    return this.analyticsService.getCycleTimeStats({ id: user.id, role: user.role as Role, workspaceId: user.workspaceId });
  }

  @Get('velocity')
  getVelocity(@CurrentUser() user: AuthUser) {
    return this.analyticsService.getVelocity({ id: user.id, role: user.role as Role, workspaceId: user.workspaceId });
  }
}
