import { Body, Controller, Get, Post, Query, UseGuards } from '@nestjs/common';
import { Role } from '@prisma/client';
import { JwtAuthGuard } from '../common/guards/jwt-auth.guard';
import { RolesGuard } from '../common/guards/roles.guard';
import { Roles } from '../common/decorators/roles.decorator';
import {
  CurrentUser,
  type AuthUser,
} from '../common/decorators/current-user.decorator';
import { DailyUpdatesService } from './daily-updates.service';
import { UpsertDailyUpdateDto } from './dto/upsert-daily-update.dto';

@Controller('daily-updates')
@UseGuards(JwtAuthGuard, RolesGuard)
export class DailyUpdatesController {
  constructor(private dailyUpdatesService: DailyUpdatesService) {}

  @Post()
  upsert(@Body() dto: UpsertDailyUpdateDto, @CurrentUser() user: AuthUser) {
    return this.dailyUpdatesService.upsert(user.id, dto);
  }

  @Get('me')
  getMine(@CurrentUser() user: AuthUser, @Query('date') date?: string) {
    return this.dailyUpdatesService.getMine(user.id, user.workspaceId, date);
  }

  @Get()
  @Roles(Role.ADMIN, Role.TEAM_LEAD)
  getTeamUpdates(@CurrentUser() user: AuthUser, @Query('date') date?: string) {
    return this.dailyUpdatesService.getTeamUpdates(
      { id: user.id, role: user.role as Role, workspaceId: user.workspaceId },
      date,
    );
  }

  @Get('standup')
  @Roles(Role.ADMIN, Role.TEAM_LEAD)
  generateStandup(@CurrentUser() user: AuthUser, @Query('date') date?: string) {
    return this.dailyUpdatesService.generateStandup(
      { id: user.id, role: user.role as Role, workspaceId: user.workspaceId },
      date,
    );
  }
}
