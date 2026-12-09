import {
  IsEmail,
  IsOptional,
  IsPhoneNumber,
  IsString,
  MinLength,
} from 'class-validator';

export class LoginDto {
  @IsOptional()
  @IsPhoneNumber('MM', {
    message: 'Please provide a valid Myanmar phone number',
  })
  phone?: string;

  @IsEmail({}, {message: 'Please provide a valid email address'})
  @IsOptional()
  email?: string;

  @IsString()
  @MinLength(8)
  password: string;
}