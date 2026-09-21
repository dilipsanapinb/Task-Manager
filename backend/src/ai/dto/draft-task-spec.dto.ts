import { IsNotEmpty, IsOptional, IsString } from 'class-validator';

export class DraftTaskSpecDto {
  @IsString()
  @IsNotEmpty()
  title: string;

  @IsOptional()
  @IsString()
  description?: string;

  @IsOptional()
  @IsString()
  projectId?: string;
}
