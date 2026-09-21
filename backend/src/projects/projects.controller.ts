import {
  Body,
  Controller,
  Delete,
  Get,
  Param,
  Patch,
  Post,
  Query,
  UseGuards,
} from '@nestjs/common';
import { Role } from '@prisma/client';
import { JwtAuthGuard } from '../common/guards/jwt-auth.guard';
import { RolesGuard } from '../common/guards/roles.guard';
import { Roles } from '../common/decorators/roles.decorator';
import { CurrentUser } from '../common/decorators/current-user.decorator';
import type { AuthUser } from '../common/decorators/current-user.decorator';
import { ProjectsService } from './projects.service';
import { CreateProjectDto } from './dto/create-project.dto';
import { UpdateProjectDto } from './dto/update-project.dto';
import { AddProjectMemberDto } from './dto/add-project-member.dto';

@Controller('projects')
@UseGuards(JwtAuthGuard, RolesGuard)
export class ProjectsController {
  constructor(private projectsService: ProjectsService) {}

  @Post()
  @Roles(Role.ADMIN, Role.TEAM_LEAD)
  create(@Body() dto: CreateProjectDto, @CurrentUser() user: AuthUser) {
    return this.projectsService.create(dto, user.id, user.workspaceId);
  }

  @Get()
  findAll(@CurrentUser() user: AuthUser, @Query('teamId') teamId?: string) {
    return this.projectsService.findAll(
      { id: user.id, role: user.role as Role, workspaceId: user.workspaceId },
      teamId,
    );
  }

  @Get(':id')
  findOne(@Param('id') id: string, @CurrentUser() user: AuthUser) {
    return this.projectsService.findOne(id, {
      id: user.id,
      role: user.role as Role,
      workspaceId: user.workspaceId,
    });
  }

  @Get(':id/health')
  @Roles(Role.ADMIN, Role.TEAM_LEAD)
  getHealth(@Param('id') id: string, @CurrentUser() user: AuthUser) {
    return this.projectsService.getHealth(id, user.workspaceId);
  }

  @Get(':id/health-trend')
  @Roles(Role.ADMIN, Role.TEAM_LEAD)
  getHealthTrend(@Param('id') id: string, @CurrentUser() user: AuthUser) {
    return this.projectsService.getHealthTrend(id, user.workspaceId);
  }

  @Patch(':id')
  update(
    @Param('id') id: string,
    @Body() dto: UpdateProjectDto,
    @CurrentUser() user: AuthUser,
  ) {
    return this.projectsService.update(id, dto, user);
  }

  @Post(':id/members')
  addMember(
    @Param('id') id: string,
    @Body() dto: AddProjectMemberDto,
    @CurrentUser() user: AuthUser,
  ) {
    return this.projectsService.addMember(id, dto, user);
  }

  @Delete(':id/members/:userId')
  removeMember(
    @Param('id') id: string,
    @Param('userId') userId: string,
    @CurrentUser() user: AuthUser,
  ) {
    return this.projectsService.removeMember(id, userId, user);
  }
}
