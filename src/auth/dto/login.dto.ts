import {
  IsEmail,
  IsNotEmpty,
  IsPhoneNumber,
  IsString,
  MinLength,
} from 'class-validator';

export class LoginDto {
  @IsNotEmpty()
  @IsPhoneNumber('MM', {
    message: 'Please provide a valid Myanmar phone number',
  })
  phone: string;

  @IsEmail()
  email?: string;

  @IsString()
  @MinLength(8)
  password: string;
}