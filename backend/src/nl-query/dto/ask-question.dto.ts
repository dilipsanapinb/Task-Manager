import { IsNotEmpty, IsString, MinLength } from 'class-validator';

export class AskQuestionDto {
  @IsString()
  @IsNotEmpty()
  @MinLength(3)
  question: string;
}
