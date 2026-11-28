import { Injectable } from '@nestjs/common';
import { CreateServiceDto } from './dto/create-service.dto.js';
import { UpdateServiceDto } from './dto/update-service.dto.js';
import { db } from '../../../prisma/db.js';

@Injectable()
export class ServiceService {
  async create(createServiceDto: CreateServiceDto) {
    return await db.orm.public.Service.create(createServiceDto);
  }

  async findAll() {
    return await db.orm.public.Service.include("variants").all();
  }

  async findOne(id: number) {
    return await db.orm.public.Service.where({id}).first();
  }

  async update(id: number, updateServiceDto: UpdateServiceDto) {
    return await db.orm.public.Service.where({id}).update(updateServiceDto);
  }

  async remove(id: number) {
    return await db.orm.public.Service.where({id}).update({isActive:false});
  }
}
