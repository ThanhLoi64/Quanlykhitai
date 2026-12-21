import {
  BadGatewayException,
  BadRequestException,
  ConflictException,
  Injectable,
  NotFoundException,
  ServiceUnavailableException,
} from '@nestjs/common';
import { PrismaService } from '../prisma/prisma.service';
import type { Prisma } from '@prisma/client';

import { CreateProductDto } from './dto/create-product.dto';
import { TransferProductsDto } from './dto/transfer-products.dto';
import { UpdateProductDto } from './dto/update-product.dto';

export type ProductVariantInput = {
  id?: number;
  weaponType?: string;
  classification?: string;
  origin?: string;
  note?: string;
};

export type ProductVariantBatchInput = {
  name: string;
  unit: string;
  categoryId: number | string;
  storageLocation?: string;
  usageHistory?: string;
  documents?: string;
  variants: ProductVariantInput[];
  deletedVariantIds?: number[];
};

function normalizeProductTypeName(name: string) {
  return name.trim().toLocaleLowerCase('vi');
}

type ProductWithRelations = Prisma.ProductGetPayload<{
  include: { category: true; details: true };
}>;

@Injectable()
export class ProductService {


  constructor(
    private prisma: PrismaService
  ){}

  async transferOptions() {
    const sourceTenantId = this.prisma.getCurrentTenantId();
    if (!sourceTenantId) throw new BadRequestException('Tenant không hợp lệ');

    return this.prisma.runWithoutTenant(async () => {
      const recipients = await this.prisma.user.findMany({
        where: { isActive: true, tenantId: { not: sourceTenantId } },
        select: {
          id: true,
          tenantId: true,
          username: true,
          fullName: true,
          tenant: { select: { name: true } },
        },
        orderBy: [{ tenantId: 'asc' }, { username: 'asc' }],
      });

      return {
        recipients: recipients.map((recipient) => ({
          userId: recipient.id,
          tenantId: recipient.tenantId,
          username: recipient.username,
          fullName: recipient.fullName,
          tenantName: recipient.tenant.name,
        })),
      };
    });
  }

  async transferProducts(dto: TransferProductsDto) {
    const sourceTenantId = this.prisma.getCurrentTenantId();
    if (!sourceTenantId) throw new BadRequestException('Tenant không hợp lệ');
    if (!Array.isArray(dto.productIds) || dto.productIds.length === 0) {
      throw new BadRequestException('Vui lòng chọn ít nhất một Khí tài');
    }

    const productIds = [...new Set(dto.productIds.map(Number))];
    if (productIds.some((id) => !Number.isInteger(id) || id <= 0)) {
      throw new BadRequestException('Danh sách Khí tài không hợp lệ');
    }

    const transferToAll = dto.transferToAll === true;
    const toUserId = Number(dto.toUserId);
    if (!transferToAll && (!Number.isInteger(toUserId) || toUserId <= 0)) {
      throw new BadRequestException(
        `ID tài khoản nhận không hợp lệ: ${String(dto.toUserId)}`,
      );
    }

    const [recipients, products] = await Promise.all([
      this.prisma.runWithoutTenant(async () =>
        transferToAll
          ? await this.prisma.user.findMany({
              where: { isActive: true, tenantId: { not: sourceTenantId } },
              select: { id: true, tenantId: true },
            })
          : await this.prisma.user.findMany({
              where: { id: toUserId, isActive: true },
              select: { id: true, tenantId: true },
            }),
      ),
      this.prisma.product.findMany({
        where: { id: { in: productIds } },
        include: { category: true },
      }),
    ]);

    if (recipients.length === 0) {
      throw new BadRequestException('Không tìm thấy tài khoản nhận hoặc tài khoản đã bị khóa');
    }
    if (recipients.some((recipient) => recipient.tenantId === sourceTenantId)) {
      throw new BadRequestException(
        'Tài khoản nhận thuộc cùng đơn vị hiện tại; chỉ có thể chuyển Khí tài sang đơn vị khác',
      );
    }
    if (products.length !== productIds.length) {
      throw new BadRequestException('Một hoặc nhiều Khí tài không thuộc đơn vị hiện tại');
    }

    const productKeys = new Set<string>();
    for (const product of products) {
      const key = `${product.category.name.trim().toLocaleLowerCase('vi')}|${product.name.trim().toLocaleLowerCase('vi')}`;
      if (productKeys.has(key)) {
        throw new ConflictException(
          `Danh sách chọn có nhiều Khí tài trùng tên "${product.name}" trong danh mục "${product.category.name}"`,
        );
      }
      productKeys.add(key);
    }

    const destinationTenantIds = [
      ...new Set(recipients.map((recipient) => recipient.tenantId)),
    ];

    const created = await this.prisma.runWithoutTenant(async () =>
      await this.prisma.$transaction(async (transaction) => {
        const transferredProducts: Array<{ id: number; name: string; tenantId: number }> = [];
        for (const destinationTenantId of destinationTenantIds) {
          for (const product of products) {
            let category = await transaction.category.findFirst({
              where: {
                tenantId: destinationTenantId,
                name: { equals: product.category.name, mode: 'insensitive' },
              },
            });
            if (!category) {
              category = await transaction.category.create({
                data: {
                  name: product.category.name,
                  description: product.category.description,
                  tenantId: destinationTenantId,
                },
              });
            }

            const existingProduct = await transaction.product.findFirst({
              where: {
                tenantId: destinationTenantId,
                categoryId: category.id,
                name: { equals: product.name.trim(), mode: 'insensitive' },
              },
              select: { id: true },
            });
            if (existingProduct) {
              if (!transferToAll) {
                throw new ConflictException(
                  `Đơn vị nhận đã có Khí tài "${product.name}" trong danh mục "${category.name}"`,
                );
              }
              continue;
            }

            const copy = await transaction.product.create({
              data: {
                name: product.name,
                unit: product.unit,
                weaponType: product.weaponType,
                classification: product.classification,
                quantity: 0,
                storageLocation: product.storageLocation,
                note: product.note,
                origin: product.origin,
                usageHistory: product.usageHistory,
                documents: product.documents,
                image: product.image,
                imageFileId: product.imageFileId,
                categoryId: category.id,
                tenantId: destinationTenantId,
              },
              select: { id: true, name: true, tenantId: true },
            });
            transferredProducts.push(copy);
          }
        }

        return transferredProducts;
      }),
    );

    return { created };
  }



  // lấy danh sách Khí tài

  findAll(){

    return this.prisma.product.findMany({

      include:{
        category:true,
        details: { include: { owner: true, warehouse: true } }
      }

    });

  }




  // lấy chi tiết Khí tài

  findOne(id: number) {
  return this.prisma.product.findUnique({
    where: {
      id,
    },
    include: {
      category: true,
      details: {
        include: {
          owner: true,
          warehouse: true,
        },
      },
    },
  });
}

async findVariants(id: number) {
  const product = await this.prisma.product.findUnique({
    where: { id },
    select: { name: true, categoryId: true },
  });
  if (!product) throw new NotFoundException('Không tìm thấy khí tài');

  const products = await this.prisma.product.findMany({
    where: { categoryId: product.categoryId },
    include: {
      category: true,
      details: {
        include: {
          owner: true,
          warehouse: true,
        },
      },
    },
    orderBy: { id: 'asc' },
  });
  return products.filter(
    (variant) =>
      normalizeProductTypeName(variant.name) ===
      normalizeProductTypeName(product.name),
  );
}

async getDetails(id:number){


return this.prisma.productDetail.findMany({

where:{


productId:id,


status:"AVAILABLE"


}


});


}


  // tạo Khí tài

  async createVariants(
    dto: ProductVariantBatchInput,
    image?: any,
  ) {
    if (!Array.isArray(dto.variants) || dto.variants.length === 0) {
      throw new BadRequestException('Cần khai báo ít nhất một biến thể');
    }
    const categoryId = Number(dto.categoryId);
    if (!Number.isInteger(categoryId) || categoryId <= 0) {
      throw new BadRequestException('Danh mục không hợp lệ');
    }

    const tenantId = this.prisma.getCurrentTenantId() ?? 1;
    const uploadedImage = image ? await this.uploadImage(image) : undefined;
    return this.prisma.$transaction(async (tx) => {
      const created: ProductWithRelations[] = [];
      for (const variant of dto.variants) {
        created.push(
          await tx.product.create({
            data: {
              name: dto.name,
              unit: dto.unit,
              weaponType: variant.weaponType || null,
              classification: variant.classification || null,
              quantity: 0,
              storageLocation: dto.storageLocation || null,
              note: variant.note || null,
              origin: variant.origin || null,
              usageHistory: dto.usageHistory || null,
              documents: dto.documents || null,
              image: uploadedImage?.url,
              imageFileId: uploadedImage?.fileId,
              tenantId,
              category: { connect: { id: categoryId } },
            },
            include: { category: true, details: true },
          }),
        );
      }
      return created;
    });
  }

  async updateVariants(
    id: number,
    dto: ProductVariantBatchInput,
    image?: any,
  ) {
    if (!Array.isArray(dto.variants) || dto.variants.length === 0) {
      throw new BadRequestException('Cần giữ lại ít nhất một biến thể');
    }
    const categoryId = Number(dto.categoryId);
    if (!Number.isInteger(categoryId) || categoryId <= 0) {
      throw new BadRequestException('Danh mục không hợp lệ');
    }
    const keptIds = dto.variants
      .map((variant) => variant.id)
      .filter((variantId): variantId is number => variantId !== undefined);
    const deletedIds = dto.deletedVariantIds || [];
    const affectedIds = [...keptIds, ...deletedIds];
    if (
      affectedIds.some((variantId) => !Number.isInteger(variantId) || variantId <= 0) ||
      new Set(keptIds).size !== keptIds.length ||
      new Set(deletedIds).size !== deletedIds.length ||
      keptIds.some((variantId) => deletedIds.includes(variantId))
    ) {
      throw new BadRequestException('Danh sách biến thể cần cập nhật không hợp lệ');
    }

    const reference = await this.prisma.product.findUnique({
      where: { id },
      select: { name: true, categoryId: true },
    });
    if (!reference) throw new NotFoundException('Không tìm thấy loại khí tài');

    let existingImage: { image: string | null; imageFileId: string | null } | undefined;
    if (affectedIds.length > 0) {
      const matchingVariants = await this.prisma.product.findMany({
        where: {
          id: { in: affectedIds },
          categoryId: reference.categoryId,
        },
        select: { id: true, name: true, image: true, imageFileId: true },
      });
      const matchingVariantCount = matchingVariants.filter(
        (variant) =>
          normalizeProductTypeName(variant.name) ===
          normalizeProductTypeName(reference.name),
      ).length;
      if (matchingVariantCount !== affectedIds.length) {
        throw new BadRequestException(
          'Danh sách biến thể đã thay đổi. Hãy tải lại trang rồi thử lại.',
        );
      }
      existingImage = matchingVariants.find((variant) => variant.image);
    }

    const tenantId = this.prisma.getCurrentTenantId() ?? 1;
    const uploadedImage = image ? await this.uploadImage(image) : undefined;
    return this.prisma.$transaction(async (tx) => {
      if (deletedIds.length > 0) {
        const variantsToDelete = await tx.product.findMany({
          where: { id: { in: deletedIds } },
          select: {
            quantity: true,
            _count: {
              select: {
                details: true,
                registrations: true,
                transfers: true,
                ammunitions: true,
              },
            },
          },
        });
        if (
          variantsToDelete.some(
            ({ quantity, _count }) =>
              quantity > 0 ||
              _count.details > 0 ||
              _count.registrations > 0 ||
              _count.transfers > 0 ||
              _count.ammunitions > 0,
          )
        ) {
          throw new BadRequestException(
            'Không thể xóa biến thể đang có số lượng tồn kho, biên chế hoặc chuyển giao',
          );
        }
      }

      const updated: ProductWithRelations[] = [];
      const created: ProductWithRelations[] = [];
      for (const variant of dto.variants) {
        const data = {
          name: dto.name,
          unit: dto.unit,
          weaponType: variant.weaponType || null,
          classification: variant.classification || null,
          storageLocation: dto.storageLocation || null,
          note: variant.note || null,
          origin: variant.origin || null,
          usageHistory: dto.usageHistory || null,
          documents: dto.documents || null,
          categoryId,
          ...(uploadedImage
            ? {
                image: uploadedImage.url,
                imageFileId: uploadedImage.fileId,
              }
            : {}),
        };
        if (variant.id !== undefined) {
          updated.push(
            await tx.product.update({
              where: { id: variant.id },
              data,
              include: { category: true, details: true },
            }),
          );
        } else {
          created.push(
            await tx.product.create({
              data: {
                ...data,
                quantity: 0,
                image: uploadedImage?.url ?? existingImage?.image ?? null,
                imageFileId:
                  uploadedImage?.fileId ?? existingImage?.imageFileId ?? null,
                tenantId,
              },
              include: { category: true, details: true },
            }),
          );
        }
      }
      for (const variantId of deletedIds) {
        await tx.product.delete({ where: { id: variantId } });
      }
      return { updated, created, deletedIds };
    });
  }

  async create(dto:CreateProductDto, image?: any){
    const uploadedImage = image ? await this.uploadImage(image) : undefined;

    return this.prisma.product.create({

      data:{


        name:dto.name,

        unit:dto.unit,

        weaponType:dto.weaponType,

        // nếu schema có classification thì giữ
        classification:dto.classification,

        quantity: 0,

        storageLocation:dto.storageLocation,

        note:dto.note,

        origin:dto.origin,
        usageHistory:dto.usageHistory,
        documents:dto.documents,

        image: uploadedImage?.url,
        imageFileId: uploadedImage?.fileId,


        category:{
          connect:{
            id:Number(dto.categoryId)
          }
        },


       details: dto.detail
?
{
  create:[
    dto.detail
  ]
}
:
undefined


      },


      include:{
        category:true,
        details:true
      }


    });


  }




  // cập nhật

  update(
    id:number,
    dto:UpdateProductDto,
    image?: any,
  ){
    return this.updateWithImage(id, dto, image);
  }

  private async updateWithImage(id: number, dto: UpdateProductDto, image?: any) {
    const uploadedImage = image ? await this.uploadImage(image) : undefined;

    return this.prisma.product.update({

      where:{
        id
      },


      data:{


        name:dto.name,

        unit:dto.unit,

        weaponType:dto.weaponType,

        classification:dto.classification,

        storageLocation:dto.storageLocation,

        note:dto.note,

        origin:dto.origin,
        usageHistory:dto.usageHistory,
        documents:dto.documents,

        ...(uploadedImage
          ? { image: uploadedImage.url, imageFileId: uploadedImage.fileId }
          : {}),


      },


      include:{
        category:true,
        details:true
      }


    });


  }

  private async uploadImage(image: any): Promise<{ url: string; fileId: string }> {
    const privateKey = process.env.IMAGEKIT_PRIVATE_KEY?.trim();
    if (!privateKey) {
      throw new ServiceUnavailableException(
        'Chưa cấu hình IMAGEKIT_PRIVATE_KEY trong apps/api/.env nên không thể tải ảnh lên.',
      );
    }

    const form = new FormData();
    form.append('file', new Blob([image.buffer], { type: image.mimetype }), image.originalname);
    form.append('fileName', `${Date.now()}-${image.originalname}`);
    form.append('folder', '/quan-ly-khi-tai/products');

    try {
      const response = await fetch('https://upload.imagekit.io/api/v1/files/upload', {
        method: 'POST',
        headers: {
          Authorization: `Basic ${Buffer.from(`${privateKey}:`).toString('base64')}`,
        },
        body: form,
      });

      if (!response.ok) {
        throw new BadGatewayException(
          'ImageKit từ chối tải ảnh lên. Hãy kiểm tra IMAGEKIT_PRIVATE_KEY và cấu hình tài khoản ImageKit.',
        );
      }

      const result = await response.json() as { url: string; fileId: string };
      return { url: result.url, fileId: result.fileId };
    } catch (error) {
      if (error instanceof BadGatewayException) throw error;
      throw new BadGatewayException(
        'Không kết nối được ImageKit để tải ảnh lên. Hãy kiểm tra kết nối mạng của máy chủ API.',
      );
    }
  }





  // xóa

  async removeVariants(ids: number[]) {
    if (
      !Array.isArray(ids) ||
      ids.length === 0 ||
      ids.some((id) => !Number.isInteger(id) || id <= 0) ||
      new Set(ids).size !== ids.length
    ) {
      throw new BadRequestException('Danh sách biến thể không hợp lệ');
    }

    const reference = await this.prisma.product.findUnique({
      where: { id: ids[0] },
      select: { name: true, categoryId: true },
    });
    if (!reference) throw new NotFoundException('Không tìm thấy loại khí tài');

    const matchingVariants = await this.prisma.product.findMany({
      where: {
        id: { in: ids },
        categoryId: reference.categoryId,
      },
      select: { id: true, name: true },
    });
    if (
      matchingVariants.filter(
        (variant) =>
          normalizeProductTypeName(variant.name) ===
          normalizeProductTypeName(reference.name),
      ).length !== ids.length
    ) {
      throw new BadRequestException(
        'Danh sách biến thể không thuộc cùng một loại khí tài',
      );
    }

    return this.prisma.$transaction(async (tx) => {
      const variantsToDelete = await tx.product.findMany({
        where: { id: { in: ids } },
        select: {
          quantity: true,
          _count: {
            select: {
              details: true,
              registrations: true,
              transfers: true,
              ammunitions: true,
            },
          },
        },
      });
      if (
        variantsToDelete.some(
          ({ quantity, _count }) =>
            quantity > 0 ||
            _count.details > 0 ||
            _count.registrations > 0 ||
            _count.transfers > 0 ||
            _count.ammunitions > 0,
        )
      ) {
        throw new BadRequestException(
          'Không thể xóa biến thể đang có số lượng tồn kho, biên chế hoặc chuyển giao',
        );
      }

      const deleted: Prisma.ProductGetPayload<object>[] = [];
      for (const id of ids) {
        deleted.push(await tx.product.delete({ where: { id } }));
      }
      return deleted;
    });
  }

  remove(id:number){


    return this.prisma.product.delete({

      where:{
        id
      }

    });


  }


}