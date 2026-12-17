import { BadRequestException } from '@nestjs/common';
import { PrismaService } from '../prisma/prisma.service';
import { CollectiveRegistrationService } from './collective-registration.service';

describe('CollectiveRegistrationService', () => {
  const tx = {
    collectiveRegistration: {
      createMany: jest.fn().mockResolvedValue({ count: 2 }),
      count: jest.fn().mockResolvedValue(0),
    },
    productDetail: {
      update: jest.fn().mockResolvedValue({}),
    },
  };
  const prisma = {
    getCurrentTenantId: jest.fn().mockReturnValue(3),
    runWithoutTenant: jest.fn((callback) => callback()),
    tenant: { findMany: jest.fn() },
    owner: { findMany: jest.fn() },
    productDetail: { findUnique: jest.fn() },
    collectiveRegistration: {
      findMany: jest.fn(),
      count: jest.fn().mockResolvedValue(0),
    },
    $transaction: jest.fn((callback) => callback(tx)),
  } as unknown as PrismaService;
  let service: CollectiveRegistrationService;

  beforeEach(() => {
    jest.clearAllMocks();
    prisma.getCurrentTenantId = jest.fn().mockReturnValue(3);
    prisma.runWithoutTenant = jest.fn((callback) => callback());
    prisma.tenant.findMany = jest.fn();
    prisma.collectiveRegistration.findMany = jest.fn().mockResolvedValue([]);
    service = new CollectiveRegistrationService(prisma);
  });

  it('lets a parent view registrations from a descendant tenant', async () => {
    prisma.tenant.findMany = jest.fn().mockResolvedValue([
      { id: 3, parentId: null },
      { id: 4, parentId: 3 },
      { id: 5, parentId: 4 },
      { id: 6, parentId: null },
    ]);
    prisma.collectiveRegistration.findMany = jest
      .fn()
      .mockResolvedValue([{ id: 10, detailId: 20 }]);

    await expect(
      service.findAll(1, 10, { tenantId: 3, role: 'ADMIN' }, 5),
    ).resolves.toMatchObject({
      items: [{ id: 10, detailId: 20 }],
      total: 1,
    });
    expect(prisma.collectiveRegistration.findMany).toHaveBeenCalledWith(
      expect.objectContaining({ where: { tenantId: 5 } }),
    );
    expect(prisma.runWithoutTenant).toHaveBeenCalled();
  });

  it('does not let a parent view a tenant outside its branch', async () => {
    prisma.tenant.findMany = jest.fn().mockResolvedValue([
      { id: 3, parentId: null },
      { id: 4, parentId: 3 },
      { id: 6, parentId: null },
    ]);

    await expect(
      service.findAll(1, 10, { tenantId: 3, role: 'ADMIN' }, 6),
    ).rejects.toMatchObject({ status: 403 });
    expect(prisma.collectiveRegistration.findMany).not.toHaveBeenCalled();
  });

  it('creates a row for each selected unit member and issues inventory', async () => {
    prisma.owner.findMany = jest
      .fn()
      .mockResolvedValue([{ id: 2 }, { id: 3 }]);
    prisma.productDetail.findUnique = jest
      .fn()
      .mockResolvedValue({ id: 6, status: 'IN_STOCK' });
    prisma.collectiveRegistration.findMany = jest.fn().mockResolvedValue([]);

    await expect(
      service.create({
        department: ' Đại đội 1 ',
        members: [
          { ownerId: 2, assignedSection: ' Trung đội 2 ' },
          { ownerId: 3, assignedSection: 'Trung đội 3' },
        ],
        detailId: 6,
      }),
    ).resolves.toEqual({ created: 2 });

    expect(tx.collectiveRegistration.createMany).toHaveBeenCalledWith({
      data: [
        {
          department: 'Đại đội 1',
          ownerId: 2,
          assignedSection: 'Trung đội 2',
          detailId: 6,
          tenantId: 3,
        },
        {
          department: 'Đại đội 1',
          ownerId: 3,
          assignedSection: 'Trung đội 3',
          detailId: 6,
          tenantId: 3,
        },
      ],
    });
    expect(tx.productDetail.update).toHaveBeenCalledWith({
      where: { id_tenantId: { id: 6, tenantId: 3 } },
      data: {
        status: 'ISSUED',
        ownerId: null,
        accessory: null,
        equipment: null,
        militaryEquipment: null,
      },
    });
  });

  it('rejects a selected member who is outside the chosen unit', async () => {
    prisma.owner.findMany = jest.fn().mockResolvedValue([]);
    prisma.productDetail.findUnique = jest
      .fn()
      .mockResolvedValue({ id: 6, status: 'IN_STOCK' });

    await expect(
      service.create({
        department: 'Đại đội 1',
        members: [{ ownerId: 2, assignedSection: 'Trung đội 2' }],
        detailId: 6,
      }),
    ).rejects.toBeInstanceOf(BadRequestException);
    expect(prisma.$transaction).not.toHaveBeenCalled();
  });

  it('rejects inventory that is no longer in stock', async () => {
    prisma.owner.findMany = jest.fn().mockResolvedValue([{ id: 2 }]);
    prisma.productDetail.findUnique = jest
      .fn()
      .mockResolvedValue({ id: 6, status: 'ISSUED' });

    await expect(
      service.create({
        department: 'Đại đội 1',
        members: [{ ownerId: 2, assignedSection: 'Trung đội 2' }],
        detailId: 6,
      }),
    ).rejects.toBeInstanceOf(BadRequestException);
    expect(prisma.$transaction).not.toHaveBeenCalled();
  });
});
