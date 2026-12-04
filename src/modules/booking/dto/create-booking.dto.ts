import { Type } from 'class-transformer';
import {
  ArrayNotEmpty,
  IsArray,
  IsDateString,
  IsInt,
  IsOptional,
  IsPositive,
  IsString,
  ValidateNested,
} from 'class-validator';

export class CreateBookingItemDto {
  @Type(() => Number)
  @IsInt()
  @IsPositive()
  serviceId: number;

  /** Duration and price come from the variant when one is chosen. */
  @IsOptional()
  @Type(() => Number)
  @IsInt()
  @IsPositive()
  variantId?: number;
}

export class CreateBookingDto {
  /** The staff member who will perform the services. */
  @Type(() => Number)
  @IsInt()
  @IsPositive()
  staffId: number;

  /** ISO 8601 start of the booking; items run back-to-back from here. */
  @IsDateString()
  startAt: string;

  @IsArray()
  @ArrayNotEmpty()
  @ValidateNested({ each: true })
  @Type(() => CreateBookingItemDto)
  items: CreateBookingItemDto[];

  @IsOptional()
  @IsString()
  notes?: string;
}
