import { Injectable, UnauthorizedException } from '@nestjs/common';
import { PassportStrategy } from '@nestjs/passport';
import { ExtractJwt, Strategy } from 'passport-jwt';
import { ConfigService } from '@nestjs/config';
import type { Request } from 'express';
import { Role } from '@prisma/client';
import { UsersService } from '../../users/users.service';
import type { AuthUser } from '../../common/decorators/current-user.decorator';

interface JwtPayload {
  sub: string;
  email: string;
  role: string;
}

@Injectable()
export class JwtStrategy extends PassportStrategy(Strategy) {
  constructor(
    private configService: ConfigService,
    private usersService: UsersService,
  ) {
    super({
      jwtFromRequest: ExtractJwt.fromAuthHeaderAsBearerToken(),
      ignoreExpiration: false,
      secretOrKey: configService.getOrThrow<string>('JWT_SECRET'),
      // Needed so validate() can read the X-Workspace-Id header for the
      // admin workspace switcher.
      passReqToCallback: true,
    });
  }

  async validate(req: Request, payload: JwtPayload): Promise<AuthUser> {
    const user = await this.usersService.findById(payload.sub);
    if (!user || !user.isActive) {
      throw new UnauthorizedException();
    }

    const homeWorkspaceId = user.workspaceId;
    // The X-Workspace-Id header (the workspace switcher) selects which
    // workspace this request operates in. Admins may pick any workspace;
    // everyone else only one they're a member of — any other value falls
    // back to their home workspace.
    const requested = req.headers['x-workspace-id'];
    const requestedWorkspaceId = Array.isArray(requested) ? requested[0] : requested;
    const canUseRequested =
      !!requestedWorkspaceId &&
      (user.role === Role.ADMIN ||
        user.workspaceMemberships.some((m) => m.workspace.id === requestedWorkspaceId));
    const workspaceId = canUseRequested ? requestedWorkspaceId : homeWorkspaceId;

    return {
      id: user.id,
      email: user.email,
      role: user.role,
      workspaceId,
      homeWorkspaceId,
    };
  }
}
