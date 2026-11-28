import { Injectable } from '@nestjs/common';
import { CreateCategoryDto } from './dto/create-category.dto.js';
import { UpdateCategoryDto } from './dto/update-category.dto.js';
import { db } from "../../../prisma/db.js"

@Injectable()
export class CategoryService {
  async create(createCategoryDto: CreateCategoryDto) {
    return await db.orm.public.Category.create(createCategoryDto);
  }

  async findAll() {
    return await db.orm.public.Category.include("services").all();
  }

  async findOne(id: number) {
    return await db.orm.public.Category.where({id}).include('services').all();
  }

  async update(id: number, updateCategoryDto: UpdateCategoryDto) {
    return await db.orm.public.Category.where({id}).update(updateCategoryDto);
  }

  async remove(id: number) {
    return await db.orm.public.Category.where({id}).update({isActive:false});
  }
}
