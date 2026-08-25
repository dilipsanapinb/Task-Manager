import { ConflictException, Injectable, NotFoundException } from '@nestjs/common';
import { PrismaService } from '../prisma/prisma.service';
import { CreateCustomRoleDto } from './dto/create-custom-role.dto';
import { UpdateCustomRoleDto } from './dto/update-custom-role.dto';

@Injectable()
export class CustomRolesService {
  constructor(private prisma: PrismaService) {}

  findAll() {
    return this.prisma.customRole.findMany({ orderBy: { name: 'asc' } });
  }

  async create(dto: CreateCustomRoleDto) {
    const existing = await this.prisma.customRole.findUnique({ where: { name: dto.name } });
    if (existing) {
      throw new ConflictException('A role with this name already exists');
    }
    return this.prisma.customRole.create({ data: { name: dto.name, tier: dto.tier } });
  }

  async update(id: string, dto: UpdateCustomRoleDto) {
    const existing = await this.prisma.customRole.findUnique({ where: { id } });
    if (!existing) {
      throw new NotFoundException('Custom role not found');
    }
    if (dto.name && dto.name !== existing.name) {
      const nameTaken = await this.prisma.customRole.findUnique({ where: { name: dto.name } });
      if (nameTaken) {
        throw new ConflictException('A role with this name already exists');
      }
    }

    const customRole = await this.prisma.customRole.update({
      where: { id },
      data: { name: dto.name, tier: dto.tier },
    });

    // The inherited tier stays live, not just a snapshot at assignment time —
    // everyone currently holding this label immediately inherits the change.
    if (dto.tier && dto.tier !== existing.tier) {
      await this.prisma.user.updateMany({
        where: { customRoleId: id },
        data: { role: dto.tier },
      });
    }

    return customRole;
  }

  async remove(id: string): Promise<void> {
    const existing = await this.prisma.customRole.findUnique({ where: { id } });
    if (!existing) {
      throw new NotFoundException('Custom role not found');
    }
    await this.prisma.customRole.delete({ where: { id } });
  }
}
