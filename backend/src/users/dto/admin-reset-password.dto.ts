import { IsString, MinLength } from 'class-validator';

/**
 * Admin-initiated password reset. Unlike ChangePasswordDto this does NOT
 * require the current password — the admin is acting on another user's
 * account and cannot know it. Authorization is enforced at the route via
 * @Roles(Role.ADMIN), not by proving knowledge of the old password.
 */
export class AdminResetPasswordDto {
  @IsString()
  @MinLength(8)
  newPassword: string;
}
