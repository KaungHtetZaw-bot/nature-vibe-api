import { Type } from 'class-transformer';
import {
  IsInt,
  IsNotEmpty,
  IsObject,
  IsOptional,
  IsPositive,
  IsString,
} from 'class-validator';
import type { NotificationData } from '../notification.service.js';

export class SendPushDto {
  /** The recipient — the push fans out to every active device of this user. */
  @Type(() => Number)
  @IsInt()
  @IsPositive()
  userId: number;

  @IsString()
  @IsNotEmpty()
  title: string;

  @IsString()
  @IsNotEmpty()
  body: string;

  /** Optional deep-link payload stored on the in-app row and sent as data. */
  @IsOptional()
  @IsObject()
  data?: NotificationData;
}
