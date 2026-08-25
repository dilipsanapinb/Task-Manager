import { Body, Controller, Delete, Get, Patch, Post, UseGuards } from '@nestjs/common';
import { Role } from '@prisma/client';
import { JwtAuthGuard } from '../common/guards/jwt-auth.guard';
import { RolesGuard } from '../common/guards/roles.guard';
import { Roles } from '../common/decorators/roles.decorator';
import {
  CurrentUser,
  type AuthUser,
} from '../common/decorators/current-user.decorator';
import { SettingsService } from './settings.service';
import { UpdateAiSettingsDto } from './dto/update-ai-settings.dto';

@Controller('settings')
@UseGuards(JwtAuthGuard, RolesGuard)
@Roles(Role.ADMIN)
export class SettingsController {
  constructor(private settingsService: SettingsService) {}

  @Get('ai')
  getAiSettings() {
    return this.settingsService.getAiSettings();
  }

  @Patch('ai')
  updateAiSettings(@Body() dto: UpdateAiSettingsDto, @CurrentUser() user: AuthUser) {
    return this.settingsService.updateAiSettings(dto, user.id);
  }

  @Delete('ai')
  resetAiSettings() {
    return this.settingsService.resetAiSettings();
  }

  @Post('ai/test')
  testConnection(@Body() dto: UpdateAiSettingsDto) {
    return this.settingsService.testConnection(dto);
  }
}
