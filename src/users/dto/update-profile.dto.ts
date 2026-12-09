import {
  IsArray,
  IsBoolean,
  IsDateString,
  IsIn,
  IsInt,
  IsNotEmpty,
  IsOptional,
  IsString,
  Min,
  ValidateIf,
} from 'class-validator';

export const GENDERS = ['MALE', 'FEMALE', 'OTHER', 'PREFER_NOT_TO_SAY'] as const;
export type GenderValue = (typeof GENDERS)[number];

/**
 * Every profile field in one DTO, all optional: the caller's roles decide
 * which of them actually apply (see `UserService.updateMeProfile`), so a
 * customer sending `bio` has it ignored rather than rejected. Unknown fields
 * are still stripped by the global ValidationPipe's `whitelist`.
 *
 * Nullable columns are typed `T | null` so a client can clear them; the three
 * non-nullable ones (experienceYears, specialization, isAvailable) use
 * `ValidateIf` instead of `IsOptional` because `IsOptional` also skips `null`,
 * which would reach the database as a null on a NOT NULL column.
 *
 * `dateOfBirth` and `hireDate` stay strings here and are parsed in the
 * service — validating after a `Transform` into `Date` would need `@IsDate`
 * and breaks on an empty string.
 */
export class UpdateProfileDto {
  // CustomerProfile
  @IsOptional()
  @IsDateString()
  dateOfBirth?: string | null;

  @IsOptional()
  @IsIn(GENDERS)
  gender?: GenderValue | null;

  @IsOptional()
  @IsString()
  @IsNotEmpty()
  address?: string | null;

  // AdminProfile / StaffProfile
  @IsOptional()
  @IsString()
  @IsNotEmpty()
  position?: string | null;

  @IsOptional()
  @IsString()
  @IsNotEmpty()
  department?: string | null;

  @IsOptional()
  @IsDateString()
  hireDate?: string | null;

  // StylistProfile
  @IsOptional()
  @IsString()
  @IsNotEmpty()
  bio?: string | null;

  @ValidateIf((_, value) => value !== undefined)
  @IsInt()
  @Min(0)
  experienceYears?: number;

  @ValidateIf((_, value) => value !== undefined)
  @IsArray()
  @IsString({ each: true })
  specialization?: string[];

  @ValidateIf((_, value) => value !== undefined)
  @IsBoolean()
  isAvailable?: boolean;

  // CustomerProfile and StylistProfile both carry an avatar.
  @IsOptional()
  @IsString()
  @IsNotEmpty()
  avatar?: string | null;
}
