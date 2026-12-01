import {
  IsNotEmpty,
  IsPhoneNumber,
  IsString,
  Matches,
} from 'class-validator';

export class ChangePhoneVerifyDto {
  @IsNotEmpty()
  @IsPhoneNumber('MM', {
    message: 'Please provide a valid Myanmar phone number',
  })
  newPhone: string;

  @IsString()
  @Matches(/^\d{6}$/, {
    message: 'OTP must be exactly 6 digits',
  })
  code: string;
}
