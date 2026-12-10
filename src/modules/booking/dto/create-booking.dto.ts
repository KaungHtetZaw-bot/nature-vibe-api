import { Type } from 'class-transformer';
import {
  ArrayNotEmpty,
  IsArray,
  IsDateString,
  IsInt,
  IsOptional,
  IsPositive,
  IsString,
  MaxLength,
  ValidateNested,
} from 'class-validator';

/**
 * One requested service. Price and duration are never taken from the client —
 * `variantId` only says *which* variant; the server reads its own numbers.
 */
export class CreateBookingItemDto {
  @Type(() => Number)
  @IsInt()
  @IsPositive()
  serviceId: number;

  /** Chosen variant of `serviceId`; omitted means the service itself. */
  @IsOptional()
  @Type(() => Number)
  @IsInt()
  @IsPositive()
  variantId?: number;
}

/**
 * `POST /bookings`. No price, duration, end time or status fields — the
 * backend derives all of them from database records.
 */
export class CreateBookingDto {
  /** The stylist who will perform the services (a StylistProfile id). */
  @Type(() => Number)
  @IsInt()
  @IsPositive()
  stylistId: number;

  /** ISO 8601 start; items run back-to-back from here. */
  @IsDateString()
  startsAt: string;

  @IsArray()
  @ArrayNotEmpty()
  @ValidateNested({ each: true })
  @Type(() => CreateBookingItemDto)
  items: CreateBookingItemDto[];

  @IsOptional()
  @IsString()
  @MaxLength(1000)
  customerNote?: string;
}
