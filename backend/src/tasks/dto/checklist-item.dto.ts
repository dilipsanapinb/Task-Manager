import { IsBoolean, IsNotEmpty, IsOptional, IsString } from 'class-validator';

export class AddChecklistItemDto {
  @IsString()
  @IsNotEmpty()
  label: string;
}

export class UpdateChecklistItemDto {
  @IsOptional()
  @IsBoolean()
  isDone?: boolean;

  @IsOptional()
  @IsString()
  label?: string;
}
