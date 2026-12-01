import { IsNotEmpty, IsPhoneNumber } from 'class-validator';

export class ChangePhoneRequestDto {
  @IsNotEmpty()
  @IsPhoneNumber('MM', {
    message: 'Please provide a valid Myanmar phone number',
  })
  newPhone: string;
}
