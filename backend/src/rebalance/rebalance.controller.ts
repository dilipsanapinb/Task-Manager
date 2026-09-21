import { Controller, Get, UseGuards } from '@nestjs/common';
import { Role } from '@prisma/client';
import { JwtAuthGuard } from '../common/guards/jwt-auth.guard';
import { RolesGuard } from '../common/guards/roles.guard';
import { Roles } from '../common/decorators/roles.decorator';
import {
  CurrentUser,
  type AuthUser,
} from '../common/decorators/current-user.decorator';
import { RebalanceService } from './rebalance.service';

@Controller('rebalance')
@UseGuards(JwtAuthGuard, RolesGuard)
@Roles(Role.ADMIN, Role.TEAM_LEAD)
export class RebalanceController {
  constructor(private rebalanceService: RebalanceService) {}

  @Get('suggestion')
  getSuggestion(@CurrentUser() user: AuthUser) {
    return this.rebalanceService.getSuggestion({ id: user.id, role: user.role as Role, workspaceId: user.workspaceId });
  }
}
