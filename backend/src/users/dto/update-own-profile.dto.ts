import { IsArray, IsOptional, IsString } from 'class-validator';

export class UpdateOwnProfileDto {
  @IsOptional()
  @IsString()
  avatarUrl?: string | null;

  @IsOptional()
  @IsArray()
  @IsString({ each: true })
  skills?: string[];
}
