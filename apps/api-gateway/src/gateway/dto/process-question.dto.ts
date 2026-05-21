import { IsString, MinLength } from 'class-validator';

export class ProcessQuestionDto {
  @IsString()
  @MinLength(3)
  question: string;
}
