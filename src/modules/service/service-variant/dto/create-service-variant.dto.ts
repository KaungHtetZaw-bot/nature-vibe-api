import { Type } from 'class-transformer';
import {
  IsBoolean,
  IsInt,
  IsNotEmpty,
  IsOptional,
  IsPositive,
  IsString,
  Matches,
  Min,
} from 'class-validator';

export class CreateServiceVariantDto {
  @Type(() => Number)
  @IsInt()
  @IsPositive()
  serviceId: number;

  @IsString()
  @IsNotEmpty()
  name: string;

  @IsOptional()
  @IsString()
  @Matches(
    /^\/uploads\/images\/service-variants\/[a-f0-9-]+\.(jpg|jpeg|png|webp)$/i,
  )
  imageUrl?: string;

  @IsOptional()
  @Type(() => Number)
  @IsInt()
  @Min(0)
  additionalPrice?: number;

  @Type(() => Number)
  @IsInt()
  @IsPositive()
  durationMinutes: number;

  @IsOptional()
  @Type(() => Boolean)
  @IsBoolean()
  isActive?: boolean;
}