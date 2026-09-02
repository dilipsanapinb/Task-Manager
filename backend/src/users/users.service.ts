import {
  BadRequestException,
  ConflictException,
  ForbiddenException,
  Injectable,
  NotFoundException,
} from '@nestjs/common';
import * as bcrypt from 'bcrypt';
import { Prisma, Role } from '@prisma/client';
import { PrismaService } from '../prisma/prisma.service';
import { CreateUserDto } from './dto/create-user.dto';
import { UpdateUserDto } from './dto/update-user.dto';
import { UpdateOwnProfileDto } from './dto/update-own-profile.dto';

const PUBLIC_USER_SELECT = {
  id: true,
  email: true,
  name: true,
  role: true,
  customRoleId: true,
  customRole: { select: { id: true, name: true, tier: true } },
  seniority: true,
  avatarUrl: true,
  skills: true,
  isActive: true,
  managerId: true,
  createdAt: true,
  updatedAt: true,
} as const;

@Injectable()
export class UsersService {
  constructor(private prisma: PrismaService) {}

  async create(dto: CreateUserDto) {
    const existing = await this.prisma.user.findUnique({ where: { email: dto.email } });
    if (existing) {
      throw new ConflictException('A user with this email already exists');
    }
    const passwordHash = await bcrypt.hash(dto.password, 10);

    // A custom role's inherited tier is authoritative over any separately
    // passed `role` — keeps the label and the enforced tier from drifting
    // apart.
    let role = dto.role;
    if (dto.customRoleId) {
      const customRole = await this.prisma.customRole.findUnique({
        where: { id: dto.customRoleId },
      });
      if (!customRole) {
        throw new NotFoundException('Custom role not found');
      }
      role = customRole.tier;
    }

    return this.prisma.user.create({
      data: {
        email: dto.email,
        passwordHash,
        name: dto.name,
        role,
        customRoleId: dto.customRoleId,
        seniority: dto.seniority,
        managerId: dto.managerId,
      },
      select: PUBLIC_USER_SELECT,
    });
  }

  findByEmail(email: string) {
    return this.prisma.user.findUnique({ where: { email } });
  }

  async findById(id: string) {
    const user = await this.prisma.user.findUnique({ where: { id }, select: PUBLIC_USER_SELECT });
    if (!user) {
      throw new NotFoundException('User not found');
    }
    return user;
  }

  // Every current caller of GET /users is a people-picker (task assignees,
  // project/team members, meeting attendees, manager selects, AI quick-add)
  // — deactivated accounts (old test/seed logins) shouldn't be assignable.
  // The admin roster table that *does* need to see/reactivate deactivated
  // users goes through findVisibleForManager instead, not this method.
  findAll() {
    return this.prisma.user.findMany({
      where: { isActive: true },
      select: PUBLIC_USER_SELECT,
      orderBy: { name: 'asc' },
    });
  }

  async update(id: string, dto: UpdateUserDto) {
    await this.findById(id);
    const { customRoleId, ...rest } = dto;
    const data: Prisma.UserUncheckedUpdateInput = { ...rest };

    if (customRoleId !== undefined) {
      if (customRoleId) {
        // Same authoritative-tier rule as create() — a custom role's tier
        // wins over any separately passed `role` in the same request.
        const customRole = await this.prisma.customRole.findUnique({
          where: { id: customRoleId },
        });
        if (!customRole) {
          throw new NotFoundException('Custom role not found');
        }
        data.customRoleId = customRoleId;
        data.role = customRole.tier;
      } else {
        data.customRoleId = null;
      }
    }

    return this.prisma.user.update({ where: { id }, data, select: PUBLIC_USER_SELECT });
  }

  /**
   * Self-service profile edit — deliberately narrow to avatar/skills only,
   * never role/isActive/managerId, so a user can never elevate their own
   * permissions through it the way the admin-only update() above can.
   */
  async updateOwnProfile(userId: string, dto: UpdateOwnProfileDto) {
    return this.prisma.user.update({
      where: { id: userId },
      // `name` is the only identity field a user may change here — still no
      // role/isActive/managerId, so this stays non-privilege-escalating.
      // Undefined fields are ignored by Prisma, so a partial update only
      // touches what the client actually sent.
      data: { name: dto.name, avatarUrl: dto.avatarUrl, skills: dto.skills },
      select: PUBLIC_USER_SELECT,
    });
  }

  async changePassword(userId: string, currentPassword: string, newPassword: string) {
    // Needs passwordHash, which PUBLIC_USER_SELECT deliberately excludes —
    // a raw findUnique here, not findById().
    const user = await this.prisma.user.findUnique({ where: { id: userId } });
    if (!user) {
      throw new NotFoundException('User not found');
    }
    const valid = await bcrypt.compare(currentPassword, user.passwordHash);
    if (!valid) {
      throw new BadRequestException('Current password is incorrect');
    }
    const passwordHash = await bcrypt.hash(newPassword, 10);
    await this.prisma.user.update({ where: { id: userId }, data: { passwordHash } });
  }

  /**
   * Admin-initiated password reset for any user. Deliberately does NOT check
   * a current password (unlike changePassword) — the admin is resetting
   * someone else's credentials, e.g. after a lockout. Authorization is the
   * @Roles(Role.ADMIN) guard on the route, not knowledge of the old password.
   */
  async adminResetPassword(id: string, newPassword: string) {
    // findById throws NotFound if the user doesn't exist.
    await this.findById(id);
    const passwordHash = await bcrypt.hash(newPassword, 10);
    await this.prisma.user.update({ where: { id }, data: { passwordHash } });
  }

  /**
   * "Delete" a user = deactivate, not a hard DELETE. Tasks/comments/activity
   * they created or are assigned to have required foreign keys back to
   * User, so a hard delete would either fail on the FK constraint or force
   * a destructive cascade through real historical data. Deactivating blocks
   * login (JwtStrategy already rejects inactive users) and drops them out of
   * findVisibleForManager, while preserving everything they're linked to.
   */
  async deactivate(id: string, actingUserId: string) {
    if (id === actingUserId) {
      throw new ForbiddenException('You cannot deactivate your own account');
    }
    await this.findById(id);
    return this.prisma.user.update({
      where: { id },
      data: { isActive: false },
      select: PUBLIC_USER_SELECT,
    });
  }

  /**
   * Users a manager can see team-wide data for: ADMIN sees every active
   * user, TEAM_LEAD sees only active users on teams they lead. Shared by
   * the admin dashboard and the daily-update standup so both use the same
   * visibility rule.
   */
  findVisibleForManager(actingUser: { id: string; role: Role }) {
    if (actingUser.role === Role.ADMIN) {
      return this.prisma.user.findMany({
        where: { isActive: true },
        select: PUBLIC_USER_SELECT,
        orderBy: { name: 'asc' },
      });
    }

    return this.prisma.user.findMany({
      where: {
        isActive: true,
        teamMemberships: { some: { team: { leadId: actingUser.id } } },
      },
      select: PUBLIC_USER_SELECT,
      orderBy: { name: 'asc' },
    });
  }
}
