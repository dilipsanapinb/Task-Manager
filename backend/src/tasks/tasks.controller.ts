import {
  Body,
  Controller,
  Delete,
  ForbiddenException,
  Get,
  Param,
  Patch,
  Post,
  Query,
  UseGuards,
} from '@nestjs/common';
import { BugSeverity, Priority, Role, TaskStatus, TaskType } from '@prisma/client';
import { JwtAuthGuard } from '../common/guards/jwt-auth.guard';
import { RolesGuard } from '../common/guards/roles.guard';
import { Roles } from '../common/decorators/roles.decorator';
import {
  CurrentUser,
  type AuthUser,
} from '../common/decorators/current-user.decorator';
import { TasksService, type TaskView } from './tasks.service';
import { DashboardService } from '../dashboard/dashboard.service';
import { CreateTaskDto } from './dto/create-task.dto';
import { UpdateTaskDto } from './dto/update-task.dto';
import { AddCommentDto } from './dto/add-comment.dto';
import { AddTagDto } from './dto/add-tag.dto';

const TASK_VIEWS: TaskView[] = ['today', 'upcoming', 'overdue'];

@Controller('tasks')
@UseGuards(JwtAuthGuard, RolesGuard)
export class TasksController {
  constructor(
    private tasksService: TasksService,
    private dashboardService: DashboardService,
  ) {}

  @Post()
  create(@Body() dto: CreateTaskDto, @CurrentUser() user: AuthUser) {
    const role = user.role as Role;
    if (dto.isChangeRequest && role !== Role.REVIEWER && role !== Role.ADMIN) {
      throw new ForbiddenException(
        'Only reviewers or admins can file application changes',
      );
    }
    return this.tasksService.create(dto, { id: user.id, role });
  }

  @Get()
  findAll(
    @CurrentUser() user: AuthUser,
    @Query('assigneeId') assigneeId?: string,
    @Query('teamId') teamId?: string,
    @Query('projectId') projectId?: string,
    @Query('status') status?: TaskStatus,
    @Query('priority') priority?: Priority,
    @Query('type') type?: TaskType,
    @Query('view') view?: string,
  ) {
    const actingUser = { id: user.id, role: user.role as Role };
    if (view && TASK_VIEWS.includes(view as TaskView)) {
      return this.tasksService.findByView(
        view as TaskView,
        { assigneeId, projectId, priority },
        actingUser,
      );
    }
    return this.tasksService.findAll(
      { assigneeId, teamId, projectId, status, priority, type },
      actingUser,
    );
  }

  @Get('status-changes')
  listStatusChanges() {
    return this.tasksService.listStatusChanges();
  }

  @Get('suggest-assignee')
  suggestAssignee(
    @CurrentUser() user: AuthUser,
    @Query('type') type?: TaskType,
    @Query('priority') priority?: Priority,
    @Query('severity') severity?: BugSeverity,
  ) {
    return this.dashboardService.suggestAssignee(
      { id: user.id, role: user.role as Role },
      { type, priority, severity },
    );
  }

  @Get(':id')
  findOne(@Param('id') id: string) {
    return this.tasksService.findById(id);
  }

  @Patch(':id')
  update(
    @Param('id') id: string,
    @Body() dto: UpdateTaskDto,
    @CurrentUser() user: AuthUser,
  ) {
    return this.tasksService.update(id, dto, {
      id: user.id,
      role: user.role as Role,
    });
  }

  @Delete(':id')
  remove(@Param('id') id: string, @CurrentUser() user: AuthUser) {
    return this.tasksService.remove(id, { id: user.id, role: user.role as Role });
  }

  @Post(':id/approve')
  @Roles(Role.ADMIN)
  approve(@Param('id') id: string, @CurrentUser() user: AuthUser) {
    return this.tasksService.approve(id, user.id);
  }

  @Post(':id/reject')
  @Roles(Role.ADMIN)
  reject(@Param('id') id: string, @CurrentUser() user: AuthUser) {
    return this.tasksService.reject(id, user.id);
  }

  @Post(':id/nudge')
  @Roles(Role.ADMIN, Role.TEAM_LEAD)
  nudge(@Param('id') id: string) {
    return this.tasksService.nudge(id);
  }

  @Post(':id/comments')
  addComment(
    @Param('id') id: string,
    @Body() dto: AddCommentDto,
    @CurrentUser() user: AuthUser,
  ) {
    return this.tasksService.addComment(id, user.id, dto.content);
  }

  @Get(':id/activities')
  listActivities(@Param('id') id: string) {
    return this.tasksService.listActivities(id);
  }

  @Post(':id/tags')
  addTag(@Param('id') id: string, @Body() dto: AddTagDto) {
    return this.tasksService.addTag(id, dto.name);
  }

  @Delete(':id/tags/:tagId')
  removeTag(@Param('id') id: string, @Param('tagId') tagId: string) {
    return this.tasksService.removeTag(id, tagId);
  }
}
