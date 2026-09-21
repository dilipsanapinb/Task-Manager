import { Body, Controller, Get, Param, Post, Query, UseGuards } from '@nestjs/common';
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
import { DraftTaskSpecDto } from './dto/draft-task-spec.dto';

@Controller('ai')
@UseGuards(JwtAuthGuard)
export class AiController {
  constructor(private aiService: AiService) {}

  @Post('extract-task')
  extractTask(@Body() dto: ExtractTaskDto, @CurrentUser() user: AuthUser) {
    return this.aiService.extractAndValidate(dto.text, user.id, user.workspaceId);
  }

  @Post('extract-tasks-bulk')
  extractTasksBulk(
    @Body() dto: ExtractTasksBulkDto,
    @CurrentUser() user: AuthUser,
  ) {
    return this.aiService.extractBulkAndValidate(dto.text, user.id, user.workspaceId);
  }

  @Post('tasks/confirm')
  confirmTask(@Body() dto: ConfirmTaskDto, @CurrentUser() user: AuthUser) {
    return this.aiService.confirmAndCreate(dto, {
      id: user.id,
      role: user.role as Role,
      workspaceId: user.workspaceId,
    });
  }

  @Get('similar-bugs')
  similarBugs(
    @CurrentUser() user: AuthUser,
    @Query('title') title: string,
    @Query('description') description?: string,
  ) {
    return this.aiService.findSimilarBugsWithNote(title, user.workspaceId, description);
  }

  @Post('draft-task-spec')
  draftTaskSpec(@Body() dto: DraftTaskSpecDto) {
    return this.aiService.draftTaskSpec(dto);
  }

  // Reuses DraftTaskSpecDto's shape (title + optional description/projectId).
  @Post('break-down-task')
  breakDownTask(@Body() dto: DraftTaskSpecDto) {
    return this.aiService.breakDownTask(dto);
  }

  @Post('tasks/:id/check-dod')
  checkDefinitionOfDone(@Param('id') id: string, @CurrentUser() user: AuthUser) {
    return this.aiService.checkDefinitionOfDone(id, user.workspaceId);
  }
}
