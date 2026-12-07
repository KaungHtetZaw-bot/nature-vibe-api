import { IsString, MinLength } from 'class-validator';

export class TestPushDto {
  @IsString()
  @MinLength(20)
  token: string;
}
