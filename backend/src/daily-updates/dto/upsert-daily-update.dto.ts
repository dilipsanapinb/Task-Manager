import { IsDateString, IsNotEmpty, IsOptional, IsString, MinLength } from 'class-validator';

export class UpsertDailyUpdateDto {
  @IsString()
  @IsNotEmpty()
  @MinLength(3)
  text: string;

  @IsOptional()
  @IsDateString()
  date?: string;
}
