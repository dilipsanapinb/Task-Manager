import {
  ForbiddenException,
  Injectable,
  NotFoundException,
} from '@nestjs/common';
import { Prisma, Role, Team } from '@prisma/client';
import { PrismaService } from '../prisma/prisma.service';
import { AuthUser } from '../common/decorators/current-user.decorator';
import { CreateTeamDto } from './dto/create-team.dto';
import { UpdateTeamDto } from './dto/update-team.dto';
import { AddTeamMemberDto } from './dto/add-team-member.dto';

const PUBLIC_USER_SELECT = {
  id: true,
  email: true,
  name: true,
  role: true,
  avatarUrl: true,
  isActive: true,
} as const;

const TEAM_INCLUDE = {
  lead: { select: PUBLIC_USER_SELECT },
  members: {
    include: { user: { select: PUBLIC_USER_SELECT } },
  },
} satisfies Prisma.TeamInclude;

@Injectable()
export class TeamsService {
  constructor(private prisma: PrismaService) {}

  create(dto: CreateTeamDto, workspaceId: string) {
    return this.prisma.team.create({
      data: {
        name: dto.name,
        description: dto.description,
        leadId: dto.leadId,
        workspaceId,
      },
      include: TEAM_INCLUDE,
    });
  }

  findAll(workspaceId: string) {
    return this.prisma.team.findMany({
      where: { workspaceId },
      include: TEAM_INCLUDE,
      orderBy: { name: 'asc' },
    });
  }

  async findOne(id: string, workspaceId: string) {
    const team = await this.prisma.team.findUnique({
      where: { id },
      include: {
        ...TEAM_INCLUDE,
        projects: true,
      },
    });
    if (!team || team.workspaceId !== workspaceId) {
      throw new NotFoundException('Team not found');
    }
    return team;
  }

  private async getTeamOrThrow(id: string, workspaceId: string): Promise<Team> {
    const team = await this.prisma.team.findUnique({ where: { id } });
    if (!team || team.workspaceId !== workspaceId) {
      throw new NotFoundException('Team not found');
    }
    return team;
  }

  private assertCanManage(team: Team, user: AuthUser) {
    const isAdmin = user.role === Role.ADMIN;
    const isOwningLead =
      user.role === Role.TEAM_LEAD && team.leadId === user.id;
    if (!isAdmin && !isOwningLead) {
      throw new ForbiddenException(
        'You do not have permission to manage this team',
      );
    }
  }

  async update(id: string, dto: UpdateTeamDto, user: AuthUser) {
    const team = await this.getTeamOrThrow(id, user.workspaceId);
    this.assertCanManage(team, user);
    return this.prisma.team.update({
      where: { id },
      data: {
        name: dto.name,
        description: dto.description,
        leadId: dto.leadId,
      },
      include: TEAM_INCLUDE,
    });
  }

  async addMember(id: string, dto: AddTeamMemberDto, user: AuthUser) {
    const team = await this.getTeamOrThrow(id, user.workspaceId);
    this.assertCanManage(team, user);

    const existing = await this.prisma.teamMember.findUnique({
      where: { teamId_userId: { teamId: id, userId: dto.userId } },
    });
    if (!existing) {
      await this.prisma.teamMember.create({
        data: { teamId: id, userId: dto.userId },
      });
    }

    return this.findOne(id, user.workspaceId);
  }

  /**
   * Deletes the team itself only. Users are never deleted: the membership rows
   * are dropped, and projects/tasks that pointed at the team are detached
   * (teamId -> null) so they survive as unassigned work rather than being
   * cascaded away.
   */
  async remove(id: string, user: AuthUser) {
    const team = await this.getTeamOrThrow(id, user.workspaceId);

    const [detachedProjects, detachedTasks, removedMemberships] =
      await this.prisma.$transaction([
        this.prisma.project.updateMany({
          where: { teamId: id },
          data: { teamId: null },
        }),
        this.prisma.task.updateMany({
          where: { teamId: id },
          data: { teamId: null },
        }),
        this.prisma.teamMember.deleteMany({ where: { teamId: id } }),
        this.prisma.team.delete({ where: { id } }),
      ]);

    return {
      id: team.id,
      name: team.name,
      detachedProjects: detachedProjects.count,
      detachedTasks: detachedTasks.count,
      removedMemberships: removedMemberships.count,
    };
  }

  async removeMember(id: string, userId: string, user: AuthUser) {
    const team = await this.getTeamOrThrow(id, user.workspaceId);
    this.assertCanManage(team, user);

    await this.prisma.teamMember.deleteMany({
      where: { teamId: id, userId },
    });

    return this.findOne(id, user.workspaceId);
  }
}
