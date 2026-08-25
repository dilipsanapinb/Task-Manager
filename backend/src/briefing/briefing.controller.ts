import { Controller, Get, UseGuards } from '@nestjs/common';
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
    return this.briefingService.generate({ id: user.id, role: user.role as Role });
  }
}
