import { Controller, Get, Query, UseGuards } from '@nestjs/common';
import { Role } from '@prisma/client';
import { JwtAuthGuard } from '../common/guards/jwt-auth.guard';
import { RolesGuard } from '../common/guards/roles.guard';
import { Roles } from '../common/decorators/roles.decorator';
import { CurrentUser } from '../common/decorators/current-user.decorator';
import type { AuthUser } from '../common/decorators/current-user.decorator';
import { DigestService } from './digest.service';

@Controller('digest')
@UseGuards(JwtAuthGuard, RolesGuard)
@Roles(Role.ADMIN, Role.TEAM_LEAD)
export class DigestController {
  constructor(private digestService: DigestService) {}

  @Get('today')
  getToday(@CurrentUser() user: AuthUser, @Query('force') force?: string) {
    return this.digestService.getToday(
      { id: user.id, role: user.role as Role, workspaceId: user.workspaceId },
      user.homeWorkspaceId,
      force === 'true',
    );
  }
}
