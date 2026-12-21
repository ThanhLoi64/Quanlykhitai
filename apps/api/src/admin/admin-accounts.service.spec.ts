import { AsyncLocalStorage } from 'node:async_hooks';
import { BadRequestException, ForbiddenException, UnauthorizedException } from '@nestjs/common';
import * as bcrypt from 'bcrypt';
import { AdminAccountsService } from './admin-accounts.service';

describe('AdminAccountsService', () => {
  let service: AdminAccountsService;
  let prisma: any;
  let transaction: any;
  let tenantStorage: AsyncLocalStorage<number | null>;

  beforeEach(() => {
    tenantStorage = new AsyncLocalStorage<number | null>();
    transaction = {
      tenant: {
        create: jest.fn(),
        findMany: jest.fn(),
        update: jest.fn(),
      },
      user: {
        create: jest.fn(),
        findUnique: jest.fn(),
        findMany: jest.fn(),
        update: jest.fn(),
        count: jest.fn(),
        delete: jest.fn(),
      },
      transfer: { deleteMany: jest.fn().mockResolvedValue({ count: 1 }) },
      registration: { deleteMany: jest.fn().mockResolvedValue({ count: 2 }) },
      repairRecord: { deleteMany: jest.fn().mockResolvedValue({ count: 3 }) },
      collectiveRegistration: { deleteMany: jest.fn().mockResolvedValue({ count: 11 }) },
      ammunition: { deleteMany: jest.fn().mockResolvedValue({ count: 4 }) },
      productDetail: { deleteMany: jest.fn().mockResolvedValue({ count: 5 }) },
      owner: { deleteMany: jest.fn().mockResolvedValue({ count: 7 }) },
      warehouse: { deleteMany: jest.fn().mockResolvedValue({ count: 8 }) },
      category: {
        findMany: jest.fn().mockResolvedValue([{ id: 34 }]),
        deleteMany: jest.fn().mockResolvedValue({ count: 9 }),
      },
      product: {
        findMany: jest.fn().mockResolvedValue([{ id: 114 }]),
        deleteMany: jest.fn().mockResolvedValue({ count: 6 }),
      },
      appLog: {
        deleteMany: jest.fn().mockResolvedValue({ count: 10 }),
        create: jest.fn().mockResolvedValue({}),
      },
    };
    prisma = {
      runWithoutTenant: (callback: () => unknown) => tenantStorage.run(null, callback),
      user: {
        findUnique: jest.fn(),
        findMany: jest.fn(),
        create: jest.fn(),
        update: jest.fn().mockResolvedValue({}),
        count: jest.fn(),
      },
      tenant: {
        create: jest.fn(),
        findMany: jest.fn(),
        update: jest.fn(),
      },
      $transaction: jest.fn((callback: (transaction: any) => unknown) => callback(transaction)),
      appLog: { create: jest.fn().mockResolvedValue({}) },
    };
    transaction.tenant.create = prisma.tenant.create;
    transaction.tenant.findMany = prisma.tenant.findMany;
    transaction.tenant.update = prisma.tenant.update;
    transaction.user.create = prisma.user.create;
    transaction.user.findMany = prisma.user.findMany;
    transaction.user.update = prisma.user.update;
    transaction.user.count = prisma.user.count;
    service = new AdminAccountsService(prisma);
  });

  it('does not allow disabling the last active SYSADMIN', async () => {
    prisma.user.findUnique.mockResolvedValue({
      id: 2,
      role: 'SYSADMIN',
      isActive: true,
      expiresAt: null,
    });
    prisma.user.count.mockResolvedValue(0);

    await expect(
      service.updateAccount(
        { id: 1, username: 'root', tenantId: 1 },
        2,
        { isActive: false },
      ),
    ).rejects.toBeInstanceOf(ForbiddenException);
    expect(prisma.user.update).not.toHaveBeenCalled();
  });

  it('returns at most ten accounts for a page and global summary counts', async () => {
    const pageAccounts = Array.from({ length: 10 }, (_, index) => ({ id: index + 1 }));
    prisma.user.findMany.mockImplementation(() => ({
      then(resolve: (accounts: typeof pageAccounts) => unknown) {
        resolve(tenantStorage.getStore() === null ? pageAccounts : pageAccounts.slice(0, 1));
      },
    }));
    prisma.user.count.mockResolvedValue(12);
    tenantStorage.enterWith(1);

    const result = await service.listAccounts(2, {});

    expect(result.accounts).toHaveLength(10);
    expect(result.total).toBe(12);
    expect(result.page).toBe(2);
    expect(result.pageSize).toBe(10);
    expect(prisma.user.findMany).toHaveBeenCalledWith(expect.objectContaining({ skip: 10, take: 10 }));
  });

  it('resets a password, requires a change, and revokes existing sessions', async () => {
    prisma.user.findUnique.mockResolvedValue({ id: 2, username: 'operator' });

    await service.resetPassword(
      { id: 1, username: 'root', tenantId: 1 },
      2,
      'initial-password',
    );

    const update = prisma.user.update.mock.calls[0][0];
    expect(update.data).toMatchObject({
      mustChangePassword: true,
      sessionVersion: { increment: 1 },
    });
    expect(update.data.password).not.toBe('initial-password');
    expect(await bcrypt.compare('initial-password', update.data.password)).toBe(true);
  });

  it('creates a new child tenant and assigns its account to the tenant', async () => {
    prisma.user.findUnique.mockResolvedValue(null);
    prisma.tenant.create.mockResolvedValue({ id: 42 });
    prisma.user.create.mockResolvedValue({
      id: 3,
      username: 'new-admin',
      fullName: 'New Admin',
      role: 'ADMIN',
    });

    const created = await service.createAccount(
      { id: 1, username: 'root', tenantId: 1 },
      {
        username: 'new-admin',
        fullName: 'New Admin',
        password: 'initial-password',
        role: 'ADMIN',
      },
    );

    expect(prisma.$transaction).toHaveBeenCalledTimes(1);
    expect(prisma.tenant.create).toHaveBeenCalledWith({
      data: {
        name: expect.stringMatching(/^new-admin tenant /),
        parentId: 1,
      },
      select: { id: true },
    });
    expect(prisma.user.create).toHaveBeenCalledWith(
      expect.objectContaining({
        data: expect.objectContaining({ tenantId: 42 }),
      }),
    );
    expect(created).toMatchObject({ username: 'new-admin', role: 'ADMIN' });
  });

  it('updates a tenant parent and records the change', async () => {
    prisma.tenant.findMany.mockResolvedValue([
      { id: 1, name: 'Root', parentId: null },
      { id: 2, name: 'Parent', parentId: 1 },
      { id: 3, name: 'Unit', parentId: null },
    ]);
    prisma.tenant.update.mockResolvedValue({ id: 3, name: 'Unit', parentId: 2 });

    const updated = await service.updateTenantHierarchy(
      { id: 1, username: 'root', tenantId: 1 },
      3,
      2,
    );

    expect(updated).toEqual({ id: 3, name: 'Unit', parentId: 2 });
    expect(prisma.tenant.update).toHaveBeenCalledWith({
      where: { id: 3 },
      data: { parentId: 2 },
      select: { id: true, name: true, parentId: true },
    });
    expect(prisma.appLog.create).toHaveBeenCalledWith(expect.objectContaining({
      data: expect.objectContaining({ action: 'Cập nhật phân cấp đơn vị' }),
    }));
  });

  it('rejects making a descendant tenant the parent', async () => {
    prisma.tenant.findMany.mockResolvedValue([
      { id: 1, name: 'Root', parentId: null },
      { id: 2, name: 'Child', parentId: 1 },
      { id: 3, name: 'Grandchild', parentId: 2 },
    ]);

    await expect(
      service.updateTenantHierarchy(
        { id: 1, username: 'root', tenantId: 1 },
        1,
        3,
      ),
    ).rejects.toBeInstanceOf(BadRequestException);
    expect(prisma.tenant.update).not.toHaveBeenCalled();
  });

  it('clears only the selected tenant data after password confirmation and preserves its accounts', async () => {
    const passwordHash = await bcrypt.hash('correct-password', 4);
    prisma.user.findUnique.mockResolvedValue({
      password: passwordHash,
      role: 'SYSADMIN',
      isActive: true,
    });
    transaction.user.findUnique.mockResolvedValue({
      id: 8,
      username: 'unit-admin',
      tenantId: 42,
      tenant: { name: 'Đơn vị 42' },
    });

    const result = await service.clearTenantData(
      { id: 1, username: 'root', tenantId: 1 },
      8,
      'xóa unit-admin',
      'correct-password',
    );

    expect(result).toMatchObject({
      username: 'unit-admin',
      tenantName: 'Đơn vị 42',
      totalDeleted: 66,
      deletedRecords: { transfers: 1, logs: 10 },
    });
    expect(prisma.$transaction).toHaveBeenCalledTimes(1);
    expect(transaction.transfer.deleteMany).toHaveBeenCalledWith({
      where: {
        OR: [
          { tenantId: 42 },
          { fromTenantId: 42 },
          { toTenantId: 42 },
          { approvalTenantId: 42 },
          { productDetail: { is: { tenantId: 42 } } },
          { ammunition: { is: { tenantId: 42 } } },
          { product: { is: { tenantId: 42 } } },
          { productId: { in: [114] } },
        ],
      },
    });
    expect(transaction.registration.deleteMany).toHaveBeenCalledWith({
      where: {
        OR: [
          { tenantId: 42 },
          { detail: { is: { tenantId: 42 } } },
          { owner: { is: { tenantId: 42 } } },
          { product: { is: { tenantId: 42 } } },
          { productId: { in: [114] } },
        ],
      },
    });
    expect(transaction.category.findMany).toHaveBeenCalledWith({
      where: { tenantId: 42 },
      select: { id: true },
    });
    expect(transaction.product.findMany).toHaveBeenCalled();
    expect(transaction.product.deleteMany).toHaveBeenCalledWith({
      where: {
        OR: [
          { tenantId: 42 },
          { categoryId: { in: [34] } },
        ],
      },
    });
    expect(transaction.repairRecord.deleteMany).toHaveBeenCalledWith({
      where: {
        OR: [
          { tenantId: 42 },
          { productDetail: { is: { tenantId: 42 } } },
        ],
      },
    });
    expect(transaction.collectiveRegistration.deleteMany).toHaveBeenCalledWith({
      where: {
        OR: [
          { tenantId: 42 },
          { detail: { is: { tenantId: 42 } } },
          { owner: { is: { tenantId: 42 } } },
        ],
      },
    });
    expect(
      transaction.collectiveRegistration.deleteMany.mock.invocationCallOrder[0],
    ).toBeLessThan(transaction.productDetail.deleteMany.mock.invocationCallOrder[0]);
    expect(transaction.ammunition.deleteMany).toHaveBeenCalledWith({
      where: {
        OR: [
          { tenantId: 42 },
          { product: { is: { tenantId: 42 } } },
          { productId: { in: [114] } },
        ],
      },
    });
    expect(transaction.productDetail.deleteMany).toHaveBeenCalledWith({
      where: {
        OR: [
          { tenantId: 42 },
          { productId: { in: [114] } },
        ],
      },
    });
    expect(
      transaction.ammunition.deleteMany.mock.invocationCallOrder[0],
    ).toBeLessThan(transaction.product.deleteMany.mock.invocationCallOrder[0]);
    for (const model of ['owner', 'warehouse', 'appLog']) {
      expect(transaction[model].deleteMany).toHaveBeenCalledWith({ where: { tenantId: 42 } });
    }
    expect(prisma.user.update).not.toHaveBeenCalled();
    expect(transaction.appLog.create).toHaveBeenCalledWith(expect.objectContaining({
      data: expect.objectContaining({ action: 'Xóa dữ liệu đơn vị' }),
    }));
  });

  it('rejects a wrong confirmation phrase without deleting data', async () => {
    const passwordHash = await bcrypt.hash('correct-password', 4);
    prisma.user.findUnique.mockResolvedValue({
      password: passwordHash,
      role: 'SYSADMIN',
      isActive: true,
    });
    transaction.user.findUnique.mockResolvedValue({
      id: 8,
      username: 'unit-admin',
      tenantId: 42,
      tenant: { name: 'Đơn vị 42' },
    });

    await expect(
      service.clearTenantData(
        { id: 1, username: 'root', tenantId: 1 },
        8,
        'xóa tài khoản khác',
        'correct-password',
      ),
    ).rejects.toBeInstanceOf(BadRequestException);
    expect(transaction.transfer.deleteMany).not.toHaveBeenCalled();
  });

  it('rejects an incorrect SYSADMIN password without deleting data', async () => {
    const passwordHash = await bcrypt.hash('correct-password', 4);
    prisma.user.findUnique.mockResolvedValue({
      password: passwordHash,
      role: 'SYSADMIN',
      isActive: true,
    });

    await expect(
      service.clearTenantData(
        { id: 1, username: 'root', tenantId: 1 },
        8,
        'xóa unit-admin',
        'wrong-password',
      ),
    ).rejects.toBeInstanceOf(UnauthorizedException);
    expect(prisma.$transaction).not.toHaveBeenCalled();
  });

  it('deletes an account after password and confirmation', async () => {
    const passwordHash = await bcrypt.hash('correct-password', 4);
    prisma.user.findUnique.mockResolvedValue({
      password: passwordHash,
      role: 'SYSADMIN',
      isActive: true,
    });
    transaction.user.findUnique.mockResolvedValue({
      id: 8,
      username: 'unit-admin',
      role: 'ADMIN',
      isActive: true,
      expiresAt: null,
    });

    const result = await service.deleteAccount(
      { id: 1, username: 'root', tenantId: 1 },
      8,
      'xóa tài khoản unit-admin',
      'correct-password',
    );

    expect(result).toEqual({ success: true, username: 'unit-admin' });
    expect(transaction.user.delete).toHaveBeenCalledWith({ where: { id: 8 } });
    expect(prisma.appLog.create).toHaveBeenCalledWith(expect.objectContaining({
      data: expect.objectContaining({ action: 'Xóa tài khoản' }),
    }));
  });

  it('does not delete the last active SYSADMIN', async () => {
    const passwordHash = await bcrypt.hash('correct-password', 4);
    prisma.user.findUnique.mockResolvedValue({
      password: passwordHash,
      role: 'SYSADMIN',
      isActive: true,
    });
    transaction.user.findUnique.mockResolvedValue({
      id: 8,
      username: 'root2',
      role: 'SYSADMIN',
      isActive: true,
      expiresAt: null,
    });
    prisma.user.count.mockResolvedValue(0);

    await expect(
      service.deleteAccount(
        { id: 1, username: 'root', tenantId: 1 },
        8,
        'xóa tài khoản root2',
        'correct-password',
      ),
    ).rejects.toBeInstanceOf(ForbiddenException);
    expect(transaction.user.delete).not.toHaveBeenCalled();
  });
});