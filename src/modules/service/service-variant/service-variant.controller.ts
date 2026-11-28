import { Controller, Get, Post, Body, Patch, Param, Delete } from '@nestjs/common';
import { ServiceVariantService } from './service-variant.service.js';
import { CreateServiceVariantDto } from './dto/create-service-variant.dto.js';
import { UpdateServiceVariantDto } from './dto/update-service-variant.dto.js';

@Controller('service-variant')
export class ServiceVariantController {
  constructor(private readonly serviceVariantService: ServiceVariantService) {}

  @Post()
  create(@Body() createServiceVariantDto: CreateServiceVariantDto) {
    return this.serviceVariantService.create(createServiceVariantDto);
  }

  @Get()
  findAll() {
    return this.serviceVariantService.findAll();
  }

  @Get(':id')
  findOne(@Param('id') id: string) {
    return this.serviceVariantService.findOne(+id);
  }

  @Patch(':id')
  update(@Param('id') id: string, @Body() updateServiceVariantDto: UpdateServiceVariantDto) {
    return this.serviceVariantService.update(+id, updateServiceVariantDto);
  }

  @Delete(':id')
  remove(@Param('id') id: string) {
    return this.serviceVariantService.remove(+id);
  }
}
