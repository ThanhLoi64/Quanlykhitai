import { BadRequestException } from '@nestjs/common';
import { PrismaService } from '../prisma/prisma.service';
import { ProductService } from './product.service';

describe('ProductService variants', () => {
  let service: ProductService;
  let prisma: any;
  let transaction: any;

  beforeEach(() => {
    transaction = {
      product: {
        create: jest.fn().mockResolvedValue({ id: 3, name: 'Súng AK' }),
        update: jest.fn().mockResolvedValue({ id: 1, name: 'Súng AK' }),
        delete: jest.fn().mockResolvedValue({ id: 2, name: 'Súng AK' }),
        findMany: jest.fn().mockResolvedValue([]),
      },
    };
    prisma = {
      getCurrentTenantId: jest.fn().mockReturnValue(42),
      product: {
        findUnique: jest.fn().mockResolvedValue({ name: 'Súng AK', categoryId: 4 }),
        findMany: jest
          .fn()
          .mockResolvedValue([
            { id: 1, name: 'Súng AK' },
            { id: 2, name: 'Súng AK' },
          ]),
      },
      $transaction: jest.fn((callback: (tx: any) => unknown) =>
        callback(transaction),
      ),
    };
    service = new ProductService(prisma as PrismaService);
  });

  it('creates a separate product row for each variant in one transaction', async () => {
    await service.createVariants({
      name: 'Súng AK',
      unit: 'Khẩu',
      categoryId: 4,
      variants: [
        { weaponType: 'Súng trường', classification: 'Phân cấp 1', origin: 'Việt Nam' },
        { classification: 'Phân cấp 2', origin: 'Liên Xô' },
      ],
    });

    expect(prisma.$transaction).toHaveBeenCalledTimes(1);
    expect(transaction.product.create).toHaveBeenCalledTimes(2);
    expect(transaction.product.create).toHaveBeenNthCalledWith(
      1,
      expect.objectContaining({
        data: expect.objectContaining({
          name: 'Súng AK',
          classification: 'Phân cấp 1',
          weaponType: 'Súng trường',
          origin: 'Việt Nam',
          quantity: 0,
          tenantId: 42,
        }),
      }),
    );
    expect(transaction.product.create).toHaveBeenNthCalledWith(
      2,
      expect.objectContaining({
        data: expect.objectContaining({
          classification: 'Phân cấp 2',
          origin: 'Liên Xô',
          tenantId: 42,
        }),
      }),
    );
  });

  it('finds all variants by product type, ignoring name casing and extra spaces', async () => {
    prisma.product.findMany.mockResolvedValue([
      { id: 1, name: 'Súng AK' },
      { id: 2, name: ' súng ak ' },
      { id: 3, name: 'Súng AKM' },
    ]);

    await expect(service.findVariants(1)).resolves.toEqual([
      { id: 1, name: 'Súng AK' },
      { id: 2, name: ' súng ak ' },
    ]);
    expect(prisma.product.findMany).toHaveBeenCalledWith(
      expect.objectContaining({ where: { categoryId: 4 } }),
    );
  });

  it('updates, adds, and removes variants together', async () => {
    prisma.product.findMany.mockResolvedValue([
      {
        id: 1,
        name: 'Súng AK',
        image: 'https://example.test/ak.jpg',
        imageFileId: 'image-1',
      },
      { id: 2, name: 'Súng AK', image: null, imageFileId: null },
    ]);
    transaction.product.findMany.mockResolvedValue([
      {
        quantity: 0,
        _count: {
          details: 0,
          registrations: 0,
          transfers: 0,
          ammunitions: 0,
        },
      },
    ]);

    await service.updateVariants(1, {
      name: 'Súng AKM',
      unit: 'Khẩu',
      categoryId: 4,
      variants: [
        { id: 1, weaponType: 'Súng trường', classification: 'Phân cấp 1', origin: 'Việt Nam' },
        { weaponType: 'Súng trường', classification: 'Phân cấp 2', origin: 'Liên Xô' },
      ],
      deletedVariantIds: [2],
    });

    expect(transaction.product.update).toHaveBeenCalledWith(
      expect.objectContaining({
        where: { id: 1 },
        data: expect.objectContaining({
          name: 'Súng AKM',
          classification: 'Phân cấp 1',
          weaponType: 'Súng trường',
        }),
      }),
    );
    expect(transaction.product.create).toHaveBeenCalledWith(
      expect.objectContaining({
        data: expect.objectContaining({
          name: 'Súng AKM',
          classification: 'Phân cấp 2',
          weaponType: 'Súng trường',
          quantity: 0,
          image: 'https://example.test/ak.jpg',
          imageFileId: 'image-1',
          tenantId: 42,
        }),
      }),
    );
    expect(transaction.product.delete).toHaveBeenCalledWith({
      where: { id: 2 },
    });
  });

  it('does not remove a variant that has inventory records or stock', async () => {
    transaction.product.findMany.mockResolvedValue([
      {
        quantity: 4,
        _count: {
          details: 0,
          registrations: 0,
          transfers: 0,
          ammunitions: 0,
        },
      },
    ]);

    await expect(
      service.updateVariants(1, {
        name: 'Súng AK',
        unit: 'Khẩu',
        categoryId: 4,
        variants: [{ id: 1 }],
        deletedVariantIds: [2],
      }),
    ).rejects.toBeInstanceOf(BadRequestException);
    expect(transaction.product.update).not.toHaveBeenCalled();
    expect(transaction.product.delete).not.toHaveBeenCalled();
  });
});
