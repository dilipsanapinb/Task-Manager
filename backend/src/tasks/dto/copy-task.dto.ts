import { IsNotEmpty, IsString } from 'class-validator';

export class CopyTaskDto {
  @IsString()
  @IsNotEmpty()
  workspaceId: string;
}
