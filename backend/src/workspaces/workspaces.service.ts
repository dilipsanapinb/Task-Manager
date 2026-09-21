import {
  BadRequestException,
  ConflictException,
  Injectable,
  NotFoundException,
} from '@nestjs/common';
import { Role } from '@prisma/client';
import { PrismaService } from '../prisma/prisma.service';
import { CreateWorkspaceDto } from './dto/create-workspace.dto';

const WORKSPACE_SELECT = {
  id: true,
  name: true,
  slug: true,
  isDefault: true,
  createdAt: true,
  updatedAt: true,
  _count: { select: { members: true } },
} as const;

/** Turns a name into a url-safe slug, e.g. "Marketing Team" -> "marketing-team". */
function slugify(name: string): string {
  return name
    .trim()
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, '-')
    .replace(/^-+|-+$/g, '');
}

@Injectable()
export class WorkspacesService {
  constructor(private prisma: PrismaService) {}

  /** Admins see every workspace; everyone else only the ones they belong to. */
  findAll(actingUser: { id: string; role: string }) {
    return this.prisma.workspace.findMany({
      where:
        actingUser.role === Role.ADMIN
          ? undefined
          : { members: { some: { userId: actingUser.id } } },
      select: WORKSPACE_SELECT,
      orderBy: [{ isDefault: 'desc' }, { name: 'asc' }],
    });
  }

  /**
   * Every active user across ALL workspaces, each with their home workspace
   * and every workspace they belong to — the cross-workspace roster the admin picks from when
   * assigning someone into a workspace. This is the one deliberately
   * un-scoped user list (admin-only); it exposes only identity + which
   * workspace someone is in, never any workspace's tasks/teams/projects, so
   * data separation is preserved.
   */
  listAllUsers() {
    return this.prisma.user.findMany({
      where: { isActive: true },
      select: {
        id: true,
        name: true,
        email: true,
        role: true,
        seniority: true,
        workspaceId: true,
        workspace: { select: { id: true, name: true } },
        workspaceMemberships: {
          select: { workspace: { select: { id: true, name: true } } },
          orderBy: { createdAt: 'asc' },
        },
      },
      orderBy: { name: 'asc' },
    });
  }

  async create(dto: CreateWorkspaceDto) {
    const baseSlug = slugify(dto.name);
    if (!baseSlug) {
      throw new BadRequestException('Workspace name must contain letters or numbers');
    }
    // Ensure a unique slug even if two workspaces share a display name.
    let slug = baseSlug;
    let n = 1;
    while (await this.prisma.workspace.findUnique({ where: { slug } })) {
      slug = `${baseSlug}-${++n}`;
    }
    return this.prisma.workspace.create({
      data: { name: dto.name.trim(), slug },
      select: WORKSPACE_SELECT,
    });
  }

  /**
   * Add a user to this workspace. Additive — they keep every workspace
   * they're already in, since one person can work across departments.
   */
  async assignUser(workspaceId: string, userId: string) {
    const workspace = await this.prisma.workspace.findUnique({ where: { id: workspaceId } });
    if (!workspace) {
      throw new NotFoundException('Workspace not found');
    }
    const user = await this.prisma.user.findUnique({ where: { id: userId } });
    if (!user) {
      throw new NotFoundException('User not found');
    }
    await this.prisma.workspaceMember.upsert({
      where: { workspaceId_userId: { workspaceId, userId } },
      create: { workspaceId, userId },
      update: {},
    });
    return { success: true };
  }

  /**
   * Remove a user from this workspace. A user must always belong to at
   * least one workspace; if this was their home, another of their
   * workspaces becomes home.
   */
  async removeUser(workspaceId: string, userId: string) {
    const user = await this.prisma.user.findUnique({
      where: { id: userId },
      select: {
        workspaceId: true,
        workspaceMemberships: { select: { workspaceId: true }, orderBy: { createdAt: 'asc' } },
      },
    });
    if (!user || !user.workspaceMemberships.some((m) => m.workspaceId === workspaceId)) {
      throw new NotFoundException('User is not a member of this workspace');
    }
    const remaining = user.workspaceMemberships.filter((m) => m.workspaceId !== workspaceId);
    if (remaining.length === 0) {
      throw new BadRequestException(
        "This is the user's only workspace — add them to another workspace first",
      );
    }
    await this.prisma.$transaction([
      ...(user.workspaceId === workspaceId
        ? [
            this.prisma.user.update({
              where: { id: userId },
              data: { workspaceId: remaining[0].workspaceId },
            }),
          ]
        : []),
      this.prisma.workspaceMember.delete({
        where: { workspaceId_userId: { workspaceId, userId } },
      }),
    ]);
    return { success: true };
  }

  async remove(id: string) {
    const workspace = await this.prisma.workspace.findUnique({
      where: { id },
      select: {
        id: true,
        isDefault: true,
        _count: { select: { members: true, tasks: true, teams: true, projects: true } },
      },
    });
    if (!workspace) {
      throw new NotFoundException('Workspace not found');
    }
    if (workspace.isDefault) {
      throw new BadRequestException('The default workspace cannot be deleted');
    }
    if (workspace._count.members > 0) {
      throw new ConflictException(
        'Remove all members from this workspace before deleting it',
      );
    }
    // Tasks, teams, and projects reference the workspace without cascading —
    // say so plainly instead of surfacing a raw foreign-key 500.
    const { tasks, teams, projects } = workspace._count;
    if (tasks + teams + projects > 0) {
      throw new ConflictException(
        `Delete this workspace's remaining ${tasks} task(s), ${teams} team(s), and ${projects} project(s) before deleting it`,
      );
    }
    await this.prisma.workspace.delete({ where: { id } });
    return { success: true };
  }
}
