import { IsNotEmpty, IsOptional, IsString, MaxLength } from 'class-validator';

/** `PATCH /bookings/:id/reject` — Admin/Staff only. */
export class RejectBookingDto {
  @IsString()
  @IsNotEmpty()
  @MaxLength(500)
  reason: string;
}

/** `PATCH /bookings/:id/cancel` — owner or Admin/Staff. */
export class CancelBookingDto {
  @IsOptional()
  @IsString()
  @MaxLength(500)
  cancellationReason?: string;
}
