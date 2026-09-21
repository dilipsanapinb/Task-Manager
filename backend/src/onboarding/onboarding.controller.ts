import { Body, Controller, Post, UseGuards } from '@nestjs/common';
import { Role } from '@prisma/client';
import { JwtAuthGuard } from '../common/guards/jwt-auth.guard';
import { RolesGuard } from '../common/guards/roles.guard';
import { Roles } from '../common/decorators/roles.decorator';
import {
  CurrentUser,
  type AuthUser,
} from '../common/decorators/current-user.decorator';
import { OnboardingService } from './onboarding.service';
import { ProvisionOnboardingDto } from './dto/provision-onboarding.dto';

@Controller('onboarding')
@UseGuards(JwtAuthGuard, RolesGuard)
export class OnboardingController {
  constructor(private onboardingService: OnboardingService) {}

  @Post('provision')
  @Roles(Role.ADMIN, Role.TEAM_LEAD)
  provision(@Body() dto: ProvisionOnboardingDto, @CurrentUser() user: AuthUser) {
    return this.onboardingService.provision(
      { id: user.id, role: user.role as Role, workspaceId: user.workspaceId },
      dto.userId,
    );
  }
}
