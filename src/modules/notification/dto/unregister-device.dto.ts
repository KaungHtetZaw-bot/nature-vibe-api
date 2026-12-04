import { IsString, MinLength } from 'class-validator';

export class UnregisterDeviceDto {
  @IsString()
  @MinLength(20)
  token: string;
}