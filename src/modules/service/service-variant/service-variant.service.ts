import { Injectable } from '@nestjs/common';
import { CreateServiceVariantDto } from './dto/create-service-variant.dto.js';
import { UpdateServiceVariantDto } from './dto/update-service-variant.dto.js';
import { db } from '../../../prisma/db.js';

@Injectable()
export class ServiceVariantService {
  async create(createServiceVariantDto: CreateServiceVariantDto) {
    return await db.orm.public.ServiceVariant.create(createServiceVariantDto);
  }

  async findAll() {
    return await db.orm.public.ServiceVariant.include("service").all();
  }

  async findOne(id: number) {
    return await db.orm.public.ServiceVariant.where({id}).include("service").first();
  }

  async update(id: number, updateServiceVariantDto: UpdateServiceVariantDto) {
    return await db.orm.public.ServiceVariant.where({id}).update(updateServiceVariantDto);
  }

  async remove(id: number) {
    return await db.orm.public.ServiceVariant.where({id}).update({isActive:false});
  }
}