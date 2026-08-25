import { IsNotEmpty, IsString, MinLength } from 'class-validator';

export class ExtractTaskDto {
  @IsString()
  @IsNotEmpty()
  @MinLength(3)
  text: string;
}
