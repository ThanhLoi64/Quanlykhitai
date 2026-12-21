import {
  BadRequestException,
Controller,
Get,
Post,
Patch,
Delete,
Body,
Param,
Req,
  UseGuards,
  UploadedFile,
  UseInterceptors,
} from '@nestjs/common';
import { FileInterceptor } from '@nestjs/platform-express';


import { ProductService } from './product.service';
import type { ProductVariantBatchInput, ProductVariantInput } from './product.service';
import { LogService } from '../log/log.service';

import { CreateProductDto } from './dto/create-product.dto';
import { TransferProductsDto } from './dto/transfer-products.dto';
import { UpdateProductDto } from './dto/update-product.dto';


import { JwtAuthGuard } from '../common/guards/jwt-auth.guard';
import { RolesGuard } from '../common/guards/roles.guard';
import { Roles } from '../common/decorators/roles.decorator';
import { ApiBearerAuth, ApiTags } from '@nestjs/swagger';

function parseVariantBatch(body: Record<string, string>): ProductVariantBatchInput {
  let variants: unknown;
  let deletedVariantIds: unknown = [];
  try {
    variants = JSON.parse(body.variants || 'null');
    deletedVariantIds = JSON.parse(body.deletedVariantIds || '[]');
  } catch {
    throw new BadRequestException('Danh sách biến thể không hợp lệ');
  }

  if (
    !Array.isArray(variants) ||
    variants.some((variant) => {
      if (!variant || typeof variant !== 'object') return true;
      const item = variant as Record<string, unknown>;
      return (
        (item.id !== undefined && typeof item.id !== 'number') ||
        (item.weaponType !== undefined && typeof item.weaponType !== 'string') ||
        (item.classification !== undefined && typeof item.classification !== 'string') ||
        (item.origin !== undefined && typeof item.origin !== 'string') ||
        (item.note !== undefined && typeof item.note !== 'string')
      );
    }) ||
    !Array.isArray(deletedVariantIds) ||
    deletedVariantIds.some((id) => typeof id !== 'number')
  ) {
    throw new BadRequestException('Danh sách biến thể không hợp lệ');
  }

  return {
    name: body.name || '',
    unit: body.unit || '',
    categoryId: body.categoryId || '',
    storageLocation: body.storageLocation,
    usageHistory: body.usageHistory,
    documents: body.documents,
    variants: variants as ProductVariantInput[],
    deletedVariantIds: deletedVariantIds as number[],
  };
}



@ApiBearerAuth()
@ApiTags("Products")
@Controller('products')
export class ProductController {


constructor(
private productService:ProductService,
private readonly logService: LogService,
){}



@Get()
@UseGuards(
JwtAuthGuard,
RolesGuard
)
findAll(){

return this.productService.findAll();

}

@Get('transfer/options')
@UseGuards(JwtAuthGuard, RolesGuard)
transferOptions(){
  return this.productService.transferOptions();
}

@Get(':id/variants')
@UseGuards(JwtAuthGuard, RolesGuard)
findVariants(@Param('id') id: string) {
  return this.productService.findVariants(Number(id));
}

@Post('transfer')
@UseGuards(JwtAuthGuard, RolesGuard)
@Roles('SYSADMIN', 'ADMIN', 'STAFF', 'USER')
async transfer(
  @Req() req:any,
  @Body() dto:TransferProductsDto,
){
  const result = await this.productService.transferProducts(dto);
  await this.logService.create(req.user, 'Chuyển Khí tài sang đơn vị khác', {
    toUserId: dto.toUserId,
    transferToAll: dto.transferToAll === true,
    productIds: dto.productIds,
    products: result.created.map((product) => product.name),
  });
  return result;
}




@Get(':id')
@UseGuards(
JwtAuthGuard,
RolesGuard
)
findOne(
@Param('id') id:string
){

return this.productService.findOne(
Number(id)
);

}


@Get(':id/details')
getDetails(
 @Param('id') id:string
){

 return this.productService.getDetails(
   Number(id)
 );

}

@Post()
@UseGuards(
JwtAuthGuard,
RolesGuard
)
@Roles('SYSADMIN', 'ADMIN', 'STAFF', 'USER')
@UseInterceptors(FileInterceptor('image'))
async create(
@Req() req:any,
@Body() dto:CreateProductDto,
@UploadedFile() image?: any,
){
  const created = await this.productService.create(dto, image);
  await this.logService.create(req.user, 'Thêm vũ khí mới', {
    id: created.id,
    name: dto.name,
    unit: dto.unit,
  });
  return created;
}

@Post('variants')
@UseGuards(JwtAuthGuard, RolesGuard)
@Roles('SYSADMIN', 'ADMIN', 'STAFF', 'USER')
@UseInterceptors(FileInterceptor('image'))
async createVariants(
  @Req() req: any,
  @Body() body: Record<string, string>,
  @UploadedFile() image?: any,
) {
  const created = await this.productService.createVariants(
    parseVariantBatch(body),
    image,
  );
  await Promise.all(
    created.map((product) =>
      this.logService.create(req.user, 'Thêm vũ khí mới', {
        id: product.id,
        name: product.name,
        unit: product.unit,
      }),
    ),
  );
  return created;
}



@Patch(':id')
@UseGuards(
JwtAuthGuard,
RolesGuard
)
@Roles('SYSADMIN', 'ADMIN', 'STAFF', 'USER')
@UseInterceptors(FileInterceptor('image'))
async update(
@Req() req:any,
@Param('id') id:string,

@Body() dto:UpdateProductDto,
@UploadedFile() image?: any,

){
  const updated = await this.productService.update(
    Number(id),
    dto,
    image,
  );
  await this.logService.create(req.user, 'Cập nhật vũ khí', {
    id: updated.id,
    field: dto.name ? 'name' : 'other',
    value: dto.name || updated.name,
    unit: updated.unit,
  });
  return updated;
}

@Patch(':id/variants')
@UseGuards(JwtAuthGuard, RolesGuard)
@Roles('SYSADMIN', 'ADMIN', 'STAFF', 'USER')
@UseInterceptors(FileInterceptor('image'))
async updateVariants(
  @Req() req: any,
  @Param('id') id: string,
  @Body() body: Record<string, string>,
  @UploadedFile() image?: any,
) {
  const result = await this.productService.updateVariants(
    Number(id),
    parseVariantBatch(body),
    image,
  );
  await this.logService.create(req.user, 'Cập nhật các biến thể vũ khí', {
    name: result.updated[0]?.name || result.created[0]?.name,
    updatedIds: result.updated.map((product) => product.id),
    createdIds: result.created.map((product) => product.id),
    deletedIds: result.deletedIds,
  });
  return result;
}



@Delete('variants')
@UseGuards(JwtAuthGuard, RolesGuard)
@Roles('SYSADMIN', 'ADMIN', 'STAFF', 'USER')
async removeVariants(
  @Req() req: any,
  @Body() body: { ids: number[] },
) {
  const removed = await this.productService.removeVariants(body?.ids);
  await this.logService.create(req.user, 'Xóa các biến thể vũ khí', {
    ids: removed.map((product) => product.id),
    name: removed[0]?.name,
  });
  return removed;
}

@Delete(':id')
@UseGuards(
  JwtAuthGuard,
  RolesGuard
)
@Roles('SYSADMIN', 'ADMIN', 'STAFF', 'USER')
async remove(
  @Req() req:any,
  @Param('id') id:string
){
  const removed = await this.productService.remove(
    Number(id)
  );
  await this.logService.create(req.user, 'Xóa vũ khí', {
    id: Number(id),
    name: removed.name,
  });
  return removed;
}

@Get('test')
test(){
 return {
   server:'OK'
 }
}
}