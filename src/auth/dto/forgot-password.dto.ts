import { IsNotEmpty, IsPhoneNumber } from 'class-validator';

export class ForgotPasswordDto {
  @IsNotEmpty()
  @IsPhoneNumber('MM', {
    message: 'Please provide a valid Myanmar phone number',
  })
  phone: string;
}
