import { IsEnum, IsString, MinLength } from 'class-validator';

export enum NotificationPlatform {
  IOS = 'IOS',
  ANDROID = 'ANDROID',
}

export class RegisterDeviceDto {
  @IsString()
  @MinLength(20)
  token: string;

  @IsEnum(NotificationPlatform)
  platform: NotificationPlatform;
}