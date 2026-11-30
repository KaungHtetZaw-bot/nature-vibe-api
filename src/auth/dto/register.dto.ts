import {
  IsEmail,
  IsNotEmpty,
  IsPhoneNumber,
  IsString,
  MinLength,
} from 'class-validator';

export class RegisterDto {
  @IsEmail()
  email?: string;

  @IsNotEmpty()
  @IsPhoneNumber('MM', {
    message: 'Please provide a valid Myanmar phone number',
  })
  phone: string;

  @IsString()
  @MinLength(3)
  username: string;

  @IsString()
  @IsNotEmpty()
  @MinLength(2)
  name: string;

  @IsString()
  @MinLength(8)
  password: string;
}