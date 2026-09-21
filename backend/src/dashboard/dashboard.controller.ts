import {
  BadRequestException,
  Controller,
  Get,
  Query,
  UseGuards,
} from '@nestjs/common';
import { Role } from '@prisma/client';
import { JwtAuthGuard } from '../common/guards/jwt-auth.guard';
import { RolesGuard } from '../common/guards/roles.guard';
import { Roles } from '../common/decorators/roles.decorator';
import {
  CurrentUser,
  type AuthUser,
} from '../common/decorators/current-user.decorator';
import { DashboardService, type AdminOverviewRange } from './dashboard.service';

const VALID_RANGES: AdminOverviewRange[] = [
  'TODAY',
  'TOMORROW',
  'THIS_WEEK',
  'NEXT_FORTNIGHT',
  'UPCOMING_MONTH',
];

@Controller('dashboard')
@UseGuards(JwtAuthGuard, RolesGuard)
export class DashboardController {
  constructor(private dashboardService: DashboardService) {}

  @Get('me')
  getMyDashboard(@CurrentUser() user: AuthUser) {
    return this.dashboardService.getMyDashboard(user.id, user.workspaceId);
  }

  @Get('me/tasks')
  getMyTasksByRange(
    @CurrentUser() user: AuthUser,
    @Query('range') range: string = 'THIS_WEEK',
  ) {
    if (!VALID_RANGES.includes(range as AdminOverviewRange)) {
      throw new BadRequestException(
        `Invalid range. Must be one of: ${VALID_RANGES.join(', ')}`,
      );
    }
    return this.dashboardService.getMyTasksByRange(
      user.id,
      user.workspaceId,
      range as AdminOverviewRange,
    );
  }

  @Get('admin')
  @Roles(Role.ADMIN, Role.TEAM_LEAD)
  getAdminDashboard(@CurrentUser() user: AuthUser) {
    return this.dashboardService.getAdminDashboard({
      id: user.id,
      role: user.role as Role,
      workspaceId: user.workspaceId,
    });
  }

  @Get('admin/teams')
  @Roles(Role.ADMIN, Role.TEAM_LEAD)
  getTeamProgress(@CurrentUser() user: AuthUser) {
    return this.dashboardService.getTeamProgress({
      id: user.id,
      role: user.role as Role,
      workspaceId: user.workspaceId,
    });
  }

  @Get('admin/blockers')
  @Roles(Role.ADMIN, Role.TEAM_LEAD)
  getBlockers(@CurrentUser() user: AuthUser) {
    return this.dashboardService.getBlockers({
      id: user.id,
      role: user.role as Role,
      workspaceId: user.workspaceId,
    });
  }

  @Get('admin/tasks')
  @Roles(Role.ADMIN, Role.TEAM_LEAD)
  getAdminTaskOverview(
    @CurrentUser() user: AuthUser,
    @Query('range') range: string = 'TODAY',
  ) {
    if (!VALID_RANGES.includes(range as AdminOverviewRange)) {
      throw new BadRequestException(
        `Invalid range. Must be one of: ${VALID_RANGES.join(', ')}`,
      );
    }
    return this.dashboardService.getAdminTaskOverview(
      { id: user.id, role: user.role as Role, workspaceId: user.workspaceId },
      range as AdminOverviewRange,
    );
  }
}
