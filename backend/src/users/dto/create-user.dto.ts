import { IsEmail, IsEnum, IsNotEmpty, IsOptional, IsString, MinLength } from 'class-validator';
import { DevelopmentStage, Role, SeniorityLevel } from '@prisma/client';

export class CreateUserDto {
  @IsEmail()
  email: string;

  @IsString()
  @MinLength(8)
  password: string;

  @IsString()
  @IsNotEmpty()
  name: string;

  @IsOptional()
  @IsEnum(Role)
  role?: Role;

  @IsOptional()
  @IsString()
  customRoleId?: string;

  @IsOptional()
  @IsEnum(SeniorityLevel)
  seniority?: SeniorityLevel;

  @IsOptional()
  @IsEnum(DevelopmentStage)
  developmentStage?: DevelopmentStage;

  @IsOptional()
  @IsString()
  managerId?: string;

  // Which workspace to create the user in (admin only). Defaults to the
  // seeded default workspace when omitted.
  @IsOptional()
  @IsString()
  workspaceId?: string;
}
