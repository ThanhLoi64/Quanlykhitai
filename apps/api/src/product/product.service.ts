import {
  BadGatewayException,
  BadRequestException,
  ConflictException,
  Injectable,
  ServiceUnavailableException,
} from '@nestjs/common';
import { PrismaService } from '../prisma/prisma.service';

import { CreateProductDto } from './dto/create-product.dto';
import { TransferProductsDto } from './dto/transfer-products.dto';
import { UpdateProductDto } from './dto/update-product.dto';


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

    const toUserId = Number(dto.toUserId);
    if (!Number.isInteger(toUserId) || toUserId <= 0) {
      throw new BadRequestException(
        `ID tài khoản nhận không hợp lệ: ${String(dto.toUserId)}`,
      );
    }

    const [recipient, products] = await Promise.all([
      this.prisma.runWithoutTenant(async () =>
        await this.prisma.user.findFirst({
          where: { id: toUserId, isActive: true },
          select: { id: true, tenantId: true },
        }),
      ),
      this.prisma.product.findMany({
        where: { id: { in: productIds } },
        include: { category: true },
      }),
    ]);

    if (!recipient) {
      throw new BadRequestException('Không tìm thấy tài khoản nhận hoặc tài khoản đã bị khóa');
    }
    if (recipient.tenantId === sourceTenantId) {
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

    const created = await this.prisma.runWithoutTenant(async () =>
      await this.prisma.$transaction(async (transaction) => {
        const transferredProducts: Array<{ id: number; name: string }> = [];
        for (const product of products) {
          let category = await transaction.category.findFirst({
            where: {
              tenantId: recipient.tenantId,
              name: { equals: product.category.name, mode: 'insensitive' },
            },
          });
          if (!category) {
            category = await transaction.category.create({
              data: {
                name: product.category.name,
                description: product.category.description,
                tenantId: recipient.tenantId,
              },
            });
          }

          const existingProduct = await transaction.product.findFirst({
            where: {
              tenantId: recipient.tenantId,
              categoryId: category.id,
              name: { equals: product.name.trim(), mode: 'insensitive' },
            },
            select: { id: true },
          });
          if (existingProduct) {
            throw new ConflictException(
              `Đơn vị nhận đã có Khí tài "${product.name}" trong danh mục "${category.name}"`,
            );
          }

          const copy = await transaction.product.create({
            data: {
              name: product.name,
              unit: product.unit,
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
              tenantId: recipient.tenantId,
            },
            select: { id: true, name: true },
          });
          transferredProducts.push(copy);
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

async getDetails(id:number){


return this.prisma.productDetail.findMany({

where:{


productId:id,


status:"AVAILABLE"


}


});


}


  // tạo Khí tài

  async create(dto:CreateProductDto, image?: any){
    const uploadedImage = image ? await this.uploadImage(image) : undefined;

    return this.prisma.product.create({

      data:{


        name:dto.name,

        unit:dto.unit,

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

  remove(id:number){


    return this.prisma.product.delete({

      where:{
        id
      }

    });


  }


}