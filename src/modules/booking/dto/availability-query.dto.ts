import { Transform, Type } from 'class-transformer';
import {
  IsDateString,
  IsInt,
  IsOptional,
  IsPositive,
  Min,
} from 'class-validator';

/**
 * Express parses `?serviceId=1&serviceId=3` into an array but `?serviceId=1`
 * into a scalar; normalize both to `number[]` before validation.
 */
const toNumberArray = ({ value }: { value: unknown }): number[] => {
  const list = Array.isArray(value) ? value : [value];
  return list
    .filter((entry) => entry !== undefined && entry !== null && entry !== '')
    .map((entry) => Number(entry));
};

/** `GET /bookings/availability` — which start times a stylist still has. */
export class BookingAvailabilityQueryDto {
  /** Calendar day (YYYY-MM-DD). */
  @IsDateString()
  date: string;

  /** StylistProfile id. */
  @Type(() => Number)
  @IsInt()
  @IsPositive()
  stylistId: number;

  /**
   * Service selections, e.g. `serviceId=1&serviceId=3`. Duration is computed
   * from these rows, never taken from the client.
   */
  @IsOptional()
  @Transform(toNumberArray)
  @IsInt({ each: true })
  @IsPositive({ each: true })
  serviceId?: number[];

  /**
   * Variant per service, positionally paired with `serviceId`; `0` means
   * "the service itself, no variant". Repeated the same way:
   * `variantId=2&variantId=0`.
   */
  @IsOptional()
  @Transform(toNumberArray)
  @IsInt({ each: true })
  @Min(0, { each: true })
  variantId?: number[];
}
