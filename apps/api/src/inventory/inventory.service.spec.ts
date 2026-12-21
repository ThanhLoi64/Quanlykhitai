import { BadRequestException } from '@nestjs/common';
import { InventoryService } from './inventory.service';

describe('InventoryService.moveWarehouse', () => {
  let service: InventoryService;
  let prisma: any;
  let transaction: any;

  beforeEach(() => {
    transaction = {
      warehouse: {
        findFirst: jest.fn().mockResolvedValue({ id: 8 }),
      },
      productDetail: {
        findMany: jest.fn().mockResolvedValue([{ id: 21 }, { id: 22 }]),
        updateMany: jest.fn().mockResolvedValue({ count: 2 }),
      },
    };
    prisma = {
      getCurrentTenantId: jest.fn().mockReturnValue(7),
      $transaction: jest.fn((callback: (tx: any) => unknown) => callback(transaction)),
    };
    service = new InventoryService(prisma);
  });

  it('moves selected in-stock items to a warehouse in the current tenant', async () => {
    await expect(
      service.moveWarehouse({ productDetailIds: [21, 22], warehouseId: 8 }),
    ).resolves.toEqual({ movedCount: 2 });

    expect(transaction.warehouse.findFirst).toHaveBeenCalledWith({
      where: { id: 8, tenantId: 7 },
      select: { id: true },
    });
    expect(transaction.productDetail.updateMany).toHaveBeenCalledWith({
      where: {
        id: { in: [21, 22] },
        tenantId: 7,
        status: 'IN_STOCK',
      },
      data: { warehouseId: 8 },
    });
  });

  describe('InventoryService.importFromExcel variants', () => {
    it('resolves a full variant label to the matching product id', async () => {
      const transaction = {
        productDetail: {
          create: jest.fn().mockResolvedValue({ id: 21, productId: 2 }),
        },
        product: { update: jest.fn().mockResolvedValue({}) },
      };
      const prisma: any = {
        getCurrentTenantId: jest.fn().mockReturnValue(7),
        product: {
          findMany: jest.fn().mockResolvedValue([
            {
              id: 1,
              name: 'Súng AK',
              classification: 'Phân cấp 1',
              origin: 'Việt Nam',
            },
            {
              id: 2,
              name: 'Súng AK',
              classification: 'Phân cấp 2',
              origin: 'Liên Xô',
            },
          ]),
          findFirst: jest.fn().mockResolvedValue({ id: 2 }),
        },
        warehouse: { findFirst: jest.fn().mockResolvedValue({ id: 8 }) },
        productDetail: { findFirst: jest.fn().mockResolvedValue(null) },
        $transaction: jest.fn((callback: (tx: any) => unknown) =>
          callback(transaction),
        ),
      };
      const service = new InventoryService(prisma);

      await expect(
        service.importFromExcel([
          {
            productName: 'Súng AK · Phân cấp 2 · Liên Xô',
            serialNumber: 'AK-002',
            warehouseName: 'Kho A',
          },
        ]),
      ).resolves.toMatchObject({ created: [{ productId: 2 }], failures: [] });

      expect(prisma.product.findFirst).toHaveBeenCalledWith(
        expect.objectContaining({ where: { id: 2, tenantId: 7 } }),
      );
      expect(transaction.productDetail.create).toHaveBeenCalledWith(
        expect.objectContaining({
          data: expect.objectContaining({
            serialNumber: 'AK-002',
            product: { connect: { id: 2 } },
          }),
        }),
      );
    });

    it('rejects an ambiguous product name without selecting an arbitrary variant', async () => {
      const prisma: any = {
        getCurrentTenantId: jest.fn().mockReturnValue(7),
        product: {
          findMany: jest.fn().mockResolvedValue([
            { id: 1, name: 'Súng AK', classification: 'Phân cấp 1' },
            { id: 2, name: 'Súng AK', classification: 'Phân cấp 2' },
          ]),
        },
      };
      const service = new InventoryService(prisma);

      await expect(
        service.importFromExcel([
          { productName: 'Súng AK', serialNumber: 'AK-003' },
        ]),
      ).resolves.toMatchObject({
        created: [],
        failures: [
          {
            row: 2,
            message: expect.stringContaining('có nhiều biến thể'),
          },
        ],
      });
    });
  });

  it('rejects items that are no longer in stock or belong to another tenant', async () => {
    transaction.productDetail.findMany.mockResolvedValue([{ id: 21 }]);

    await expect(
      service.moveWarehouse({ productDetailIds: [21, 22], warehouseId: 8 }),
    ).rejects.toBeInstanceOf(BadRequestException);
    expect(transaction.productDetail.updateMany).not.toHaveBeenCalled();
  });

  it('rejects duplicate or empty item selections', async () => {
    await expect(
      service.moveWarehouse({ productDetailIds: [21, 21], warehouseId: 8 }),
    ).rejects.toBeInstanceOf(BadRequestException);
    await expect(
      service.moveWarehouse({ productDetailIds: [], warehouseId: 8 }),
    ).rejects.toBeInstanceOf(BadRequestException);
    expect(prisma.$transaction).not.toHaveBeenCalled();
  });

  it('preserves product variant fields when accepting a transfer to another tenant', async () => {
    const sourceProduct = {
      id: 3,
      name: 'Súng AK',
      unit: 'khẩu',
      weaponType: 'AK-47',
      classification: 'Phân cấp 1',
      origin: 'Việt Nam',
      note: 'Báng gỗ',
      quantity: 1,
      storageLocation: null,
      category: { name: 'Súng bộ binh', description: null },
    };
    const transaction: any = {
      transfer: {
        findFirst: jest.fn().mockResolvedValue({
          id: 9,
          productId: sourceProduct.id,
          productDetailId: 21,
          toTenantId: 8,
          toWarehouseId: 12,
        }),
        update: jest.fn().mockResolvedValue({ id: 9, status: 'ACCEPTED' }),
      },
      product: {
        findUnique: jest.fn().mockResolvedValue(sourceProduct),
        findFirst: jest.fn().mockResolvedValue(null),
        create: jest.fn().mockResolvedValue({ id: 15 }),
        update: jest.fn().mockResolvedValue({}),
      },
      category: {
        findFirst: jest.fn().mockResolvedValue({ id: 6 }),
        create: jest.fn(),
      },
      productDetail: { update: jest.fn().mockResolvedValue({}) },
    };
    const inventoryService = new InventoryService({
      getCurrentTenantId: jest.fn().mockReturnValue(7),
    } as any);

    await expect(
      inventoryService.respondToTransfer(
        { id: 4, tenantId: 7 },
        9,
        true,
        undefined,
        transaction,
        7,
      ),
    ).resolves.toMatchObject({ status: 'ACCEPTED' });

    expect(transaction.product.findFirst).toHaveBeenCalledWith({
      where: {
        tenantId: 8,
        name: sourceProduct.name,
        categoryId: 6,
        classification: sourceProduct.classification,
        weaponType: sourceProduct.weaponType,
        origin: sourceProduct.origin,
        note: sourceProduct.note,
      },
    });
    expect(transaction.product.create).toHaveBeenCalledWith({
      data: expect.objectContaining({
        name: sourceProduct.name,
        weaponType: sourceProduct.weaponType,
        classification: sourceProduct.classification,
        origin: sourceProduct.origin,
        note: sourceProduct.note,
        tenantId: 8,
      }),
    });
  });

  it('keeps weapon products whose name contains ammunition terminology', async () => {
    const products = [
      {
        id: 1,
        name: 'Súng phóng lựu đạn',
        categoryId: 2,
        category: { id: 2, name: 'Vũ khí' },
      },
      {
        id: 2,
        name: 'Đạn 7.62mm',
        categoryId: 3,
        category: { id: 3, name: 'Đạn dược' },
      },
    ];
    const inventoryService = new InventoryService({
      product: { findMany: jest.fn().mockResolvedValue(products) },
      warehouse: { findMany: jest.fn().mockResolvedValue([]) },
      productDetail: { groupBy: jest.fn().mockResolvedValue([]) },
    } as any);

    await expect(inventoryService.findPageOptions()).resolves.toMatchObject({
      products: [products[0]],
    });
  });
});
