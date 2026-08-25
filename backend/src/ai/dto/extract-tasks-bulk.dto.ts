import { IsNotEmpty, IsString, MinLength } from 'class-validator';

export class ExtractTasksBulkDto {
  @IsString()
  @IsNotEmpty()
  @MinLength(10)
  text: string;
}
