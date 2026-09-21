import {
  Body,
  Controller,
  Delete,
  Get,
  Param,
  Patch,
  Post,
  UseGuards,
} from '@nestjs/common';
import { Role } from '@prisma/client';
import { JwtAuthGuard } from '../common/guards/jwt-auth.guard';
import { RolesGuard } from '../common/guards/roles.guard';
import { Roles } from '../common/decorators/roles.decorator';
import { ModuleAreasService } from './module-areas.service';
import { CreateModuleAreaDto } from './dto/create-module-area.dto';
import { UpdateModuleAreaDto } from './dto/update-module-area.dto';

@Controller('module-areas')
@UseGuards(JwtAuthGuard, RolesGuard)
export class ModuleAreasController {
  constructor(private moduleAreasService: ModuleAreasService) {}

  // Everyone can see the ownership map; only managers/admins can change it.
  @Get()
  findAll() {
    return this.moduleAreasService.findAll();
  }

  @Post()
  @Roles(Role.ADMIN, Role.TEAM_LEAD)
  create(@Body() dto: CreateModuleAreaDto) {
    return this.moduleAreasService.create(dto);
  }

  @Patch(':id')
  @Roles(Role.ADMIN, Role.TEAM_LEAD)
  update(@Param('id') id: string, @Body() dto: UpdateModuleAreaDto) {
    return this.moduleAreasService.update(id, dto);
  }

  @Delete(':id')
  @Roles(Role.ADMIN, Role.TEAM_LEAD)
  remove(@Param('id') id: string) {
    return this.moduleAreasService.remove(id);
  }
}
