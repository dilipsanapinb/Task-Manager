import { IsNotEmpty, IsOptional, IsString } from 'class-validator';

export class UpdateAiSettingsDto {
  @IsString()
  @IsNotEmpty()
  provider: string;

  @IsString()
  @IsNotEmpty()
  model: string;

  @IsString()
  @IsNotEmpty()
  baseUrl: string;

  /** Omit or leave empty to keep the currently-stored key unchanged. */
  @IsOptional()
  @IsString()
  apiKey?: string;
}
