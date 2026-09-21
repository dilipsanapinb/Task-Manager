import { IsBoolean, IsEnum, IsOptional, IsString } from 'class-validator';
import { DevelopmentStage, Role, SeniorityLevel } from '@prisma/client';

export class UpdateUserDto {
  @IsOptional()
  @IsString()
  name?: string;

  @IsOptional()
  @IsEnum(Role)
  role?: Role;

  @IsOptional()
  @IsString()
  customRoleId?: string | null;

  @IsOptional()
  @IsEnum(SeniorityLevel)
  seniority?: SeniorityLevel;

  @IsOptional()
  @IsEnum(DevelopmentStage)
  developmentStage?: DevelopmentStage;

  @IsOptional()
  @IsBoolean()
  isActive?: boolean;

  @IsOptional()
  @IsString()
  managerId?: string;

  // Change a user's home workspace (admin only). Other memberships are kept;
  // add/remove those through /workspaces/:id/users.
  @IsOptional()
  @IsString()
  workspaceId?: string;
}
