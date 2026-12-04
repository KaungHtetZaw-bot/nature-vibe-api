import { Type } from "class-transformer";
import {
  IsBoolean,
  IsInt,
  IsNotEmpty,
  IsOptional,
  IsPositive,
  IsString,
  Matches,
  Min,
} from "class-validator";

export class CreateServiceDto {
  @Type(() => Number)
  @IsInt()
  categoryId: number;

  @IsString()
  @IsNotEmpty()
  name: string;

  @IsOptional()
  @IsString()
  description?: string;

  @IsOptional()
  @IsString()
  @Matches(/^\/uploads\/images\/services\/[a-f0-9-]+\.(jpg|jpeg|png|webp)$/i)
  imageUrl?: string;

  @Type(() => Number)
  @IsInt()
  @Min(0)
  basePrice: number;

  /** Base duration when the service is booked without a variant. */
  @Type(() => Number)
  @IsInt()
  @IsPositive()
  durationMinutes: number;

  @IsOptional()
  @Type(() => Boolean)
  @IsBoolean()
  isActive?: boolean;
}