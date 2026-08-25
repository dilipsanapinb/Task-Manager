import { Body, Controller, Get, Post, Query, UseGuards } from '@nestjs/common';
import { Role } from '@prisma/client';
import { JwtAuthGuard } from '../common/guards/jwt-auth.guard';
import {
  CurrentUser,
  type AuthUser,
} from '../common/decorators/current-user.decorator';
import { AiService } from './ai.service';
import { ExtractTaskDto } from './dto/extract-task.dto';
import { ExtractTasksBulkDto } from './dto/extract-tasks-bulk.dto';
import { ConfirmTaskDto } from './dto/confirm-task.dto';

@Controller('ai')
@UseGuards(JwtAuthGuard)
export class AiController {
  constructor(private aiService: AiService) {}

  @Post('extract-task')
  extractTask(@Body() dto: ExtractTaskDto, @CurrentUser() user: AuthUser) {
    return this.aiService.extractAndValidate(dto.text, user.id);
  }

  @Post('extract-tasks-bulk')
  extractTasksBulk(
    @Body() dto: ExtractTasksBulkDto,
    @CurrentUser() user: AuthUser,
  ) {
    return this.aiService.extractBulkAndValidate(dto.text, user.id);
  }

  @Post('tasks/confirm')
  confirmTask(@Body() dto: ConfirmTaskDto, @CurrentUser() user: AuthUser) {
    return this.aiService.confirmAndCreate(dto, {
      id: user.id,
      role: user.role as Role,
    });
  }

  @Get('similar-bugs')
  similarBugs(@Query('title') title: string, @Query('description') description?: string) {
    return this.aiService.findSimilarBugsWithNote(title, description);
  }
}
