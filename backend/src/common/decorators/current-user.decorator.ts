import { createParamDecorator, ExecutionContext } from '@nestjs/common';

export interface AuthUser {
  id: string;
  email: string;
  role: string;
  /**
   * The workspace this request operates in. Defaults to the home workspace;
   * members of several workspaces (and admins, for any) may pick another via the X-Workspace-Id
   * header (resolved in JwtStrategy). All data access is scoped to this.
   */
  workspaceId: string;
  /** The user's own (home) workspace, regardless of any header override. */
  homeWorkspaceId: string;
}

export const CurrentUser = createParamDecorator((_data: unknown, ctx: ExecutionContext): AuthUser => {
  const request = ctx.switchToHttp().getRequest();
  return request.user;
});
