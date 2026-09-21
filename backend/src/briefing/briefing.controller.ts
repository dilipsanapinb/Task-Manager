import { Controller, Get, Param, UseGuards } from '@nestjs/common';
import { Role } from '@prisma/client';
import { JwtAuthGuard } from '../common/guards/jwt-auth.guard';
import { RolesGuard } from '../common/guards/roles.guard';
import { Roles } from '../common/decorators/roles.decorator';
import {
  CurrentUser,
  type AuthUser,
} from '../common/decorators/current-user.decorator';
import { BriefingService } from './briefing.service';

@Controller('briefing')
@UseGuards(JwtAuthGuard, RolesGuard)
export class BriefingController {
  constructor(private briefingService: BriefingService) {}

  @Get()
  @Roles(Role.ADMIN, Role.TEAM_LEAD)
  generate(@CurrentUser() user: AuthUser) {
    return this.briefingService.generate({
      id: user.id,
      role: user.role as Role,
      workspaceId: user.workspaceId,
    });
  }

  @Get('weekly')
  @Roles(Role.ADMIN, Role.TEAM_LEAD)
  generateWeekly(@CurrentUser() user: AuthUser) {
    return this.briefingService.generateWeekly({
      id: user.id,
      role: user.role as Role,
      workspaceId: user.workspaceId,
    });
  }

  @Get('one-on-one/:userId')
  @Roles(Role.ADMIN, Role.TEAM_LEAD)
  generateOneOnOne(@Param('userId') userId: string, @CurrentUser() user: AuthUser) {
    return this.briefingService.generateOneOnOne(
      { id: user.id, role: user.role as Role, workspaceId: user.workspaceId },
      userId,
    );
  }

  @Get('growth-signals')
  @Roles(Role.ADMIN, Role.TEAM_LEAD)
  generateGrowthSignals(@CurrentUser() user: AuthUser) {
    return this.briefingService.generateGrowthSignals({
      id: user.id,
      role: user.role as Role,
      workspaceId: user.workspaceId,
    });
  }
}
