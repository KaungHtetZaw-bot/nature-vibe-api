import {
  IsEmail,
  IsNotEmpty,
  IsOptional,
  IsPhoneNumber,
  IsString,
  MinLength,
} from 'class-validator';

export class RegisterDto {
  @IsEmail({}, {message: 'Please provide a valid email address'})
  @IsOptional()
  email?: string;

  @IsNotEmpty()
  @IsPhoneNumber('MM', {
    message: 'Please provide a valid Myanmar phone number',
  })
  phone: string;

  @IsString()
  @MinLength(3)
  @IsOptional()
  username: string;

  @IsString()
  @IsNotEmpty()
  @MinLength(2)
  name: string;

  @IsString()
  @MinLength(8)
  password: string;
}