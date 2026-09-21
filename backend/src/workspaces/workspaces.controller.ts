import {
  Body,
  Controller,
  Delete,
  Get,
  Param,
  Post,
  UseGuards,
} from '@nestjs/common';
import { Role } from '@prisma/client';
import { JwtAuthGuard } from '../common/guards/jwt-auth.guard';
import { RolesGuard } from '../common/guards/roles.guard';
import { Roles } from '../common/decorators/roles.decorator';
import { CurrentUser, type AuthUser } from '../common/decorators/current-user.decorator';
import { WorkspacesService } from './workspaces.service';
import { CreateWorkspaceDto } from './dto/create-workspace.dto';
import { AssignUserDto } from './dto/assign-user.dto';

@Controller('workspaces')
@UseGuards(JwtAuthGuard, RolesGuard)
export class WorkspacesController {
  constructor(private workspacesService: WorkspacesService) {}

  // Any authenticated user can list workspaces for the switcher — admins get
  // all of them, everyone else only the ones they belong to. Only admins can
  // create, assign, or delete.
  @Get()
  findAll(@CurrentUser() user: AuthUser) {
    return this.workspacesService.findAll(user);
  }

  // The cross-workspace user roster for the assignment picker (admin only).
  // Declared before any ':id' route so the literal path matches first.
  @Get('users')
  @Roles(Role.ADMIN)
  listAllUsers() {
    return this.workspacesService.listAllUsers();
  }

  @Post()
  @Roles(Role.ADMIN)
  create(@Body() dto: CreateWorkspaceDto) {
    return this.workspacesService.create(dto);
  }

  @Post(':id/users')
  @Roles(Role.ADMIN)
  assignUser(@Param('id') id: string, @Body() dto: AssignUserDto) {
    return this.workspacesService.assignUser(id, dto.userId);
  }

  @Delete(':id/users/:userId')
  @Roles(Role.ADMIN)
  removeUser(@Param('id') id: string, @Param('userId') userId: string) {
    return this.workspacesService.removeUser(id, userId);
  }

  @Delete(':id')
  @Roles(Role.ADMIN)
  remove(@Param('id') id: string) {
    return this.workspacesService.remove(id);
  }
}
