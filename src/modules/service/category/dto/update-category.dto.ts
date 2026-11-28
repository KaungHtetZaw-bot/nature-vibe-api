import { PartialType } from '@nestjs/mapped-types';
import { CreateCategoryDto } from './create-category.dto.js';
import { IsBoolean, IsString } from 'class-validator';

export class UpdateCategoryDto extends PartialType(CreateCategoryDto) {}
