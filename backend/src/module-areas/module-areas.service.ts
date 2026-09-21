import { Injectable, NotFoundException } from '@nestjs/common';
import { Prisma } from '@prisma/client';
import { PrismaService } from '../prisma/prisma.service';
import { CreateModuleAreaDto } from './dto/create-module-area.dto';
import { UpdateModuleAreaDto } from './dto/update-module-area.dto';

const PUBLIC_USER_SELECT = {
  id: true,
  name: true,
  email: true,
  avatarUrl: true,
  seniority: true,
} satisfies Prisma.UserSelect;

const MODULE_AREA_INCLUDE = {
  owner: { select: PUBLIC_USER_SELECT },
  project: { select: { id: true, name: true } },
  members: { include: { user: { select: PUBLIC_USER_SELECT } } },
} satisfies Prisma.ModuleAreaInclude;

function dedupeIds(ids?: string[]): string[] {
  return Array.from(new Set((ids ?? []).filter((id) => !!id)));
}

@Injectable()
export class ModuleAreasService {
  constructor(private prisma: PrismaService) {}

  findAll() {
    return this.prisma.moduleArea.findMany({
      include: MODULE_AREA_INCLUDE,
      orderBy: { name: 'asc' },
    });
  }

  create(dto: CreateModuleAreaDto) {
    const memberIds = dedupeIds(dto.memberIds);
    return this.prisma.moduleArea.create({
      data: {
        name: dto.name,
        description: dto.description,
        ownerId: dto.ownerId || undefined,
        projectId: dto.projectId || undefined,
        members: memberIds.length
          ? { create: memberIds.map((userId) => ({ userId })) }
          : undefined,
      },
      include: MODULE_AREA_INCLUDE,
    });
  }

  async update(id: string, dto: UpdateModuleAreaDto) {
    const existing = await this.prisma.moduleArea.findUnique({ where: { id } });
    if (!existing) {
      throw new NotFoundException('Module area not found');
    }

    const data: Prisma.ModuleAreaUpdateInput = {};
    if (dto.name !== undefined) data.name = dto.name;
    if (dto.description !== undefined) data.description = dto.description || null;
    if (dto.ownerId !== undefined) {
      data.owner = dto.ownerId ? { connect: { id: dto.ownerId } } : { disconnect: true };
    }
    if (dto.projectId !== undefined) {
      data.project = dto.projectId ? { connect: { id: dto.projectId } } : { disconnect: true };
    }
    // Members are replaced wholesale when provided — simplest correct
    // reconciliation for a small membership list.
    if (dto.memberIds !== undefined) {
      const memberIds = dedupeIds(dto.memberIds);
      data.members = {
        deleteMany: {},
        create: memberIds.map((userId) => ({ userId })),
      };
    }

    return this.prisma.moduleArea.update({
      where: { id },
      data,
      include: MODULE_AREA_INCLUDE,
    });
  }

  async remove(id: string): Promise<void> {
    const existing = await this.prisma.moduleArea.findUnique({ where: { id } });
    if (!existing) {
      throw new NotFoundException('Module area not found');
    }
    await this.prisma.moduleArea.delete({ where: { id } });
  }
}
