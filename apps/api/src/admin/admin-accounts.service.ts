import {
  BadRequestException,
  ConflictException,
  ForbiddenException,
  Injectable,
  NotFoundException,
  UnauthorizedException,
} from '@nestjs/common';
import { randomUUID } from 'node:crypto';
import * as bcrypt from 'bcrypt';
import { Prisma } from '@prisma/client';
import { PrismaService } from '../prisma/prisma.service';

const manageableRoles = ['SYSADMIN', 'ADMIN', 'STAFF'] as const;
type ManageableRole = (typeof manageableRoles)[number];
type AdminActor = { id: number; username: string; tenantId: number };

@Injectable()
export class AdminAccountsService {
  constructor(private readonly prisma: PrismaService) {}

  listTenants() {
    return this.prisma.runWithoutTenant(() =>
      this.prisma.tenant.findMany({
        select: {
          id: true,
          name: true,
          parentId: true,
          users: {
            select: { id: true, username: true, fullName: true, role: true },
            orderBy: { username: 'asc' },
          },
        },
        orderBy: [{ parentId: 'asc' }, { name: 'asc' }],
      }),
    );
  }

  async updateTenantHierarchy(actor: AdminActor, id: number, parentIdInput: unknown) {
    if (parentIdInput === undefined) {
      throw new BadRequestException('Đơn vị cha không hợp lệ');
    }

    const parentId = parentIdInput === null ? null : this.tenantIdValue(parentIdInput);
    const updated = await this.prisma.runWithoutTenant(() =>
      this.prisma.$transaction(
        async (transaction) => {
          const tenants = await transaction.tenant.findMany({
            select: { id: true, name: true, parentId: true },
          });
          const tenant = tenants.find((item) => item.id === id);
          if (!tenant) throw new NotFoundException('Không tìm thấy đơn vị');
          if (parentId !== null && !tenants.some((item) => item.id === parentId)) {
            throw new BadRequestException('Đơn vị cha không tồn tại');
          }
          if (parentId === id) {
            throw new BadRequestException('Một đơn vị không thể là cha của chính nó');
          }

          const childrenByParent = new Map<number, number[]>();
          for (const item of tenants) {
            if (item.parentId === null) continue;
            const children = childrenByParent.get(item.parentId) ?? [];
            children.push(item.id);
            childrenByParent.set(item.parentId, children);
          }

          const descendants = new Set<number>();
          const pending = [...(childrenByParent.get(id) ?? [])];
          while (pending.length > 0) {
            const descendantId = pending.pop()!;
            if (descendants.has(descendantId)) continue;
            descendants.add(descendantId);
            pending.push(...(childrenByParent.get(descendantId) ?? []));
          }
          if (parentId !== null && descendants.has(parentId)) {
            throw new BadRequestException('Không thể chọn đơn vị con làm đơn vị cha');
          }

          return transaction.tenant.update({
            where: { id },
            data: { parentId },
            select: { id: true, name: true, parentId: true },
          });
        },
        { isolationLevel: Prisma.TransactionIsolationLevel.Serializable },
      ),
    );

    await this.audit(actor, 'Cập nhật phân cấp đơn vị', `${updated.name} → ${parentId ?? 'đơn vị gốc'}`);
    return updated;
  }

  listAccounts(
    page: number,
    filters: { search?: string; role?: string; status?: string; presence?: string },
  ) {
    return this.prisma.runWithoutTenant(async () => {
      const now = new Date();
      const onlineSince = new Date(now.getTime() - 2 * 60 * 1000);
      const conditions: Prisma.UserWhereInput[] = [];
      const search = filters.search?.trim();

      if (search) {
        conditions.push({
          OR: [
            { username: { contains: search, mode: 'insensitive' } },
            { fullName: { contains: search, mode: 'insensitive' } },
            { tenant: { is: { name: { contains: search, mode: 'insensitive' } } } },
          ],
        });
      }
      if (filters.role) conditions.push({ role: filters.role as Prisma.UserWhereInput['role'] });
      if (filters.status === 'active') conditions.push({ isActive: true });
      if (filters.status === 'inactive') conditions.push({ isActive: false });
      if (filters.presence === 'online') {
        conditions.push({
          isActive: true,
          lastActivityAt: { gte: onlineSince },
          OR: [{ expiresAt: null }, { expiresAt: { gt: now } }],
        });
      }
      if (filters.presence === 'offline') {
        conditions.push({
          OR: [
            { isActive: false },
            { expiresAt: { lte: now } },
            { lastActivityAt: null },
            { lastActivityAt: { lt: onlineSince } },
          ],
        });
      }

      const where: Prisma.UserWhereInput = conditions.length ? { AND: conditions } : {};
      const onlineWhere: Prisma.UserWhereInput = {
        isActive: true,
        lastActivityAt: { gte: onlineSince },
        OR: [{ expiresAt: null }, { expiresAt: { gt: now } }],
      };
      const [total, allAccounts, activeAccounts, onlineAccounts, accounts] = await Promise.all([
        this.prisma.user.count({ where }),
        this.prisma.user.count(),
        this.prisma.user.count({ where: { isActive: true } }),
        this.prisma.user.count({ where: onlineWhere }),
        this.prisma.user.findMany({
          where,
          skip: (page - 1) * 10,
          take: 10,
          select: {
            id: true,
            username: true,
            fullName: true,
            role: true,
            isActive: true,
            mustChangePassword: true,
            expiresAt: true,
            lastLoginAt: true,
            lastActivityAt: true,
            createdAt: true,
            tenantId: true,
            tenant: { select: { name: true } },
          },
          orderBy: [{ role: 'asc' }, { username: 'asc' }],
        }),
      ]);

      return {
        accounts,
        total,
        page,
        pageSize: 10,
        summary: {
          total: allAccounts,
          active: activeAccounts,
          inactive: allAccounts - activeAccounts,
          online: onlineAccounts,
          offline: allAccounts - onlineAccounts,
        },
      };
    });
  }

  async getLoginHistory(id: number) {
    return this.prisma.runWithoutTenant(async () => {
      const account = await this.prisma.user.findUnique({
        where: { id },
        select: { id: true },
      });
      if (!account) throw new NotFoundException('Không tìm thấy tài khoản');

      return this.prisma.appLog.findMany({
        where: {
          userId: id,
          action: { in: ['Đăng nhập thành công', 'Đăng nhập thất bại'] },
        },
        select: { id: true, action: true, detail: true, createdAt: true },
        orderBy: { createdAt: 'desc' },
        take: 100,
      });
    });
  }

  async createAccount(actor: AdminActor, body: Record<string, unknown>) {
    const username = this.requiredText(body.username, 'Tên đăng nhập', 100);
    const fullName = this.requiredText(body.fullName, 'Họ và tên', 150);
    const password = this.passwordValue(body.password);
    const role = this.roleValue(body.role);
    const expiresAt = this.dateValue(body.expiresAt);
    const mustChangePassword = body.mustChangePassword !== false;

    return this.prisma.runWithoutTenant(async () => {
      const existing = await this.prisma.user.findUnique({
        where: { username },
        select: { id: true },
      });
      if (existing) throw new ConflictException('Tên đăng nhập đã tồn tại');
      this.validateExpiry(expiresAt);

      const hashedPassword = await bcrypt.hash(password, 10);
      const created = await this.prisma.$transaction(async (transaction) => {
        const tenant = await transaction.tenant.create({
          data: {
            name: `${username} tenant ${randomUUID()}`,
            parentId: actor.tenantId,
          },
          select: { id: true },
        });

        return transaction.user.create({
          data: {
            username,
            fullName,
            password: hashedPassword,
            role: role as any,
            tenantId: tenant.id,
            parentUserId: actor.id,
            expiresAt,
            mustChangePassword,
          },
          select: { id: true, username: true, fullName: true, role: true },
        });
      });
      await this.audit(actor, 'Tạo tài khoản', `${created.username} (${role})`);
      return created;
    });
  }

  async updateAccount(actor: AdminActor, id: number, body: Record<string, unknown>) {
    return this.prisma.runWithoutTenant(async () => {
      const current = await this.prisma.user.findUnique({ where: { id } });
      if (!current) throw new NotFoundException('Không tìm thấy tài khoản');

      const data: Record<string, unknown> = {};
      if ('fullName' in body) data.fullName = this.requiredText(body.fullName, 'Họ và tên', 150);
      if ('role' in body) {
        data.role = body.role === 'USER' && current.role === 'USER'
          ? 'USER'
          : this.roleValue(body.role);
      }
      if ('isActive' in body) {
        if (typeof body.isActive !== 'boolean') throw new BadRequestException('Trạng thái tài khoản không hợp lệ');
        data.isActive = body.isActive;
      }
      if ('tenantId' in body) {
        const tenantId = this.tenantIdValue(body.tenantId);
        const tenant = await this.prisma.tenant.findUnique({ where: { id: tenantId }, select: { id: true } });
        if (!tenant) throw new BadRequestException('Đơn vị không tồn tại');
        data.tenantId = tenantId;
      }
      if ('expiresAt' in body) {
        const expiresAt = this.dateValue(body.expiresAt);
        this.validateExpiry(expiresAt);
        data.expiresAt = expiresAt;
      }
      if ('mustChangePassword' in body) {
        if (typeof body.mustChangePassword !== 'boolean') throw new BadRequestException('Trạng thái đổi mật khẩu không hợp lệ');
        data.mustChangePassword = body.mustChangePassword;
      }
      if (Object.keys(data).length === 0) throw new BadRequestException('Không có thay đổi để lưu');

      const nextRole = (data.role as string | undefined) ?? current.role;
      const nextActive = (data.isActive as boolean | undefined) ?? current.isActive;
      const nextExpiry = ('expiresAt' in data ? data.expiresAt : current.expiresAt) as Date | null;
      await this.ensureSystemAdminRemains(actor, current, nextRole, nextActive, nextExpiry);

      const securityChange =
        (data.role !== undefined && data.role !== current.role) ||
        (data.isActive !== undefined && data.isActive !== current.isActive) ||
        (data.tenantId !== undefined && data.tenantId !== current.tenantId) ||
        (data.mustChangePassword !== undefined && data.mustChangePassword !== current.mustChangePassword) ||
        (data.expiresAt !== undefined &&
          (data.expiresAt as Date | null)?.getTime() !== current.expiresAt?.getTime());
      const updated = await this.prisma.user.update({
        where: { id },
        data: {
          ...data,
          ...(securityChange ? { sessionVersion: { increment: 1 } } : {}),
        } as any,
        select: {
          id: true,
          username: true,
          fullName: true,
          role: true,
          isActive: true,
          mustChangePassword: true,
          expiresAt: true,
          lastLoginAt: true,
          lastActivityAt: true,
          tenantId: true,
          tenant: { select: { name: true } },
        },
      });
      await this.audit(actor, 'Cập nhật tài khoản', `${updated.username} (${Object.keys(data).join(', ')})`);
      return updated;
    });
  }

  async resetPassword(actor: AdminActor, id: number, passwordInput: unknown) {
    const password = this.passwordValue(passwordInput);
    return this.prisma.runWithoutTenant(async () => {
      const account = await this.prisma.user.findUnique({ where: { id }, select: { id: true, username: true } });
      if (!account) throw new NotFoundException('Không tìm thấy tài khoản');

      await this.prisma.user.update({
        where: { id },
        data: {
          password: await bcrypt.hash(password, 10),
          mustChangePassword: true,
          sessionVersion: { increment: 1 },
        },
      });
      await this.audit(actor, 'Đặt lại mật khẩu', account.username);
      return { success: true, mustChangePassword: true };
    });
  }

  async revokeSessions(actor: AdminActor, id: number) {
    return this.prisma.runWithoutTenant(async () => {
      const account = await this.prisma.user.findUnique({ where: { id }, select: { id: true, username: true } });
      if (!account) throw new NotFoundException('Không tìm thấy tài khoản');

      await this.prisma.user.update({ where: { id }, data: { sessionVersion: { increment: 1 } } });
      await this.audit(actor, 'Thu hồi phiên đăng nhập', account.username);
      return { success: true };
    });
  }

  async deleteAccount(
    actor: AdminActor,
    accountId: number,
    confirmationInput: unknown,
    passwordInput: unknown,
  ) {
    const confirmationText = this.requiredText(confirmationInput, 'Dòng xác nhận', 200);
    if (typeof passwordInput !== 'string' || !passwordInput || passwordInput.length > 128) {
      throw new BadRequestException('Mật khẩu không hợp lệ');
    }

    return this.prisma.runWithoutTenant(async () => {
      const administrator = await this.prisma.user.findUnique({
        where: { id: actor.id },
        select: { password: true, role: true, isActive: true },
      });
      if (!administrator || administrator.role !== 'SYSADMIN' || !administrator.isActive) {
        throw new ForbiddenException('Chỉ SYSADMIN đang hoạt động được xóa tài khoản');
      }
      if (!(await bcrypt.compare(passwordInput, administrator.password))) {
        throw new UnauthorizedException('Mật khẩu không đúng');
      }

      const deleted = await this.prisma.$transaction(
        async (transaction) => {
          const target = await transaction.user.findUnique({
            where: { id: accountId },
            select: {
              id: true,
              username: true,
              role: true,
              isActive: true,
              expiresAt: true,
            },
          });
          if (!target) throw new NotFoundException('Không tìm thấy tài khoản');
          if (target.id === actor.id) {
            throw new ForbiddenException('Không thể xóa tài khoản đang đăng nhập');
          }
          if (
            confirmationText.toLocaleLowerCase('vi-VN') !==
            `xóa tài khoản ${target.username}`.toLocaleLowerCase('vi-VN')
          ) {
            throw new BadRequestException(
              `Vui lòng nhập đúng dòng xác nhận: xóa tài khoản ${target.username}`,
            );
          }

          const isEligibleSysadmin =
            target.role === 'SYSADMIN' &&
            target.isActive &&
            (!target.expiresAt || target.expiresAt > new Date());
          if (isEligibleSysadmin) {
            const otherSysadmins = await transaction.user.count({
              where: {
                id: { not: target.id },
                role: 'SYSADMIN',
                isActive: true,
                OR: [{ expiresAt: null }, { expiresAt: { gt: new Date() } }],
              },
            });
            if (otherSysadmins === 0) {
              throw new ForbiddenException('Phải duy trì ít nhất một SYSADMIN đang hoạt động');
            }
          }

          await transaction.user.delete({ where: { id: target.id } });
          return target;
        },
        { isolationLevel: Prisma.TransactionIsolationLevel.Serializable },
      );

      await this.audit(actor, 'Xóa tài khoản', deleted.username);
      return { success: true, username: deleted.username };
    });
  }

  async clearTenantData(
    actor: AdminActor,
    accountId: number,
    confirmationInput: unknown,
    passwordInput: unknown,
  ) {
    const confirmationText = this.requiredText(confirmationInput, 'Dòng xác nhận', 200);
    if (typeof passwordInput !== 'string' || !passwordInput || passwordInput.length > 128) {
      throw new BadRequestException('Mật khẩu không hợp lệ');
    }

    return this.prisma.runWithoutTenant(async () => {
      const administrator = await this.prisma.user.findUnique({
        where: { id: actor.id },
        select: { password: true, role: true, isActive: true },
      });
      if (!administrator || administrator.role !== 'SYSADMIN' || !administrator.isActive) {
        throw new ForbiddenException('Chỉ SYSADMIN đang hoạt động được xóa dữ liệu đơn vị');
      }
      if (!(await bcrypt.compare(passwordInput, administrator.password))) {
        throw new UnauthorizedException('Mật khẩu không đúng');
      }

      const { target, deletedRecords } = await this.prisma.$transaction(
        async (transaction) => {
          const target = await transaction.user.findUnique({
            where: { id: accountId },
            select: {
              id: true,
              username: true,
              tenantId: true,
              tenant: { select: { name: true } },
            },
          });
          if (!target) throw new NotFoundException('Không tìm thấy tài khoản');

          if (confirmationText.toLocaleLowerCase('vi-VN') !== `xóa ${target.username}`.toLocaleLowerCase('vi-VN')) {
            throw new BadRequestException(`Vui lòng nhập đúng dòng xác nhận: xóa ${target.username}`);
          }

          const tenantCategories = await transaction.category.findMany({
            where: { tenantId: target.tenantId },
            select: { id: true },
          });
          const categoryIds = tenantCategories.map((category) => category.id);

          const tenantProducts = await transaction.product.findMany({
            where: {
              OR: [
                { tenantId: target.tenantId },
                ...(categoryIds.length > 0 ? [{ categoryId: { in: categoryIds } }] : []),
              ],
            },
            select: { id: true },
          });
          const productIds = tenantProducts.map((product) => product.id);

          const transfers = await transaction.transfer.deleteMany({
            where: {
              OR: [
                { tenantId: target.tenantId },
                { fromTenantId: target.tenantId },
                { toTenantId: target.tenantId },
                { approvalTenantId: target.tenantId },
                { productDetail: { is: { tenantId: target.tenantId } } },
                { ammunition: { is: { tenantId: target.tenantId } } },
                { product: { is: { tenantId: target.tenantId } } },
                ...(productIds.length > 0 ? [{ productId: { in: productIds } }] : []),
              ],
            },
          });
          const registrations = await transaction.registration.deleteMany({
            where: {
              OR: [
                { tenantId: target.tenantId },
                { detail: { is: { tenantId: target.tenantId } } },
                { owner: { is: { tenantId: target.tenantId } } },
                { product: { is: { tenantId: target.tenantId } } },
                ...(productIds.length > 0 ? [{ productId: { in: productIds } }] : []),
              ],
            },
          });
          const repairs = await transaction.repairRecord.deleteMany({
            where: {
              OR: [
                { tenantId: target.tenantId },
                { productDetail: { is: { tenantId: target.tenantId } } },
              ],
            },
          });
          const collectiveRegistrations = await transaction.collectiveRegistration.deleteMany({
            where: {
              OR: [
                { tenantId: target.tenantId },
                { detail: { is: { tenantId: target.tenantId } } },
                { owner: { is: { tenantId: target.tenantId } } },
              ],
            },
          });
          const ammunition = await transaction.ammunition.deleteMany({
            where: {
              OR: [
                { tenantId: target.tenantId },
                { product: { is: { tenantId: target.tenantId } } },
                ...(productIds.length > 0 ? [{ productId: { in: productIds } }] : []),
              ],
            },
          });
          const productDetails = await transaction.productDetail.deleteMany({
            where: {
              OR: [
                { tenantId: target.tenantId },
                ...(productIds.length > 0 ? [{ productId: { in: productIds } }] : []),
              ],
            },
          });
          const products = await transaction.product.deleteMany({
            where: {
              OR: [
                { tenantId: target.tenantId },
                ...(categoryIds.length > 0 ? [{ categoryId: { in: categoryIds } }] : []),
              ],
            },
          });
          const owners = await transaction.owner.deleteMany({
            where: { tenantId: target.tenantId },
          });
          const warehouses = await transaction.warehouse.deleteMany({
            where: { tenantId: target.tenantId },
          });
          const categories = await transaction.category.deleteMany({
            where: { tenantId: target.tenantId },
          });
          const logs = await transaction.appLog.deleteMany({
            where: { tenantId: target.tenantId },
          });
          const counts = {
            transfers: transfers.count,
            registrations: registrations.count,
            repairs: repairs.count,
            collectiveRegistrations: collectiveRegistrations.count,
            ammunition: ammunition.count,
            productDetails: productDetails.count,
            products: products.count,
            owners: owners.count,
            warehouses: warehouses.count,
            categories: categories.count,
            logs: logs.count,
          };

          await transaction.appLog.create({
            data: {
              userId: actor.id,
              username: actor.username,
              tenantId: actor.tenantId,
              action: 'Xóa dữ liệu đơn vị',
              detail: `${target.tenant.name} (${target.username}); ${Object.values(counts).reduce((sum, count) => sum + count, 0)} bản ghi`,
            },
          });
          return { target, deletedRecords: counts };
        },
        { isolationLevel: Prisma.TransactionIsolationLevel.Serializable },
      );

      return {
        username: target.username,
        tenantName: target.tenant.name,
        deletedRecords,
        totalDeleted: Object.values(deletedRecords).reduce<number>((sum, count) => sum + Number(count), 0),
      };
    });
  }

  private async ensureSystemAdminRemains(
    actor: AdminActor,
    current: { id: number; role: string; isActive: boolean },
    role: string,
    isActive: boolean,
    expiresAt: Date | null,
  ) {
    const isEligible = role === 'SYSADMIN' && isActive && (!expiresAt || expiresAt > new Date());
    if (current.id === actor.id && !isEligible) {
      throw new ForbiddenException('Không thể vô hiệu hóa, hết hạn hoặc hạ quyền tài khoản đang đăng nhập');
    }
    if (current.role === 'SYSADMIN' && current.isActive && !isEligible) {
      const otherAdmins = await this.prisma.user.count({
        where: {
          id: { not: current.id },
          role: 'SYSADMIN',
          isActive: true,
          OR: [{ expiresAt: null }, { expiresAt: { gt: new Date() } }],
        },
      });
      if (otherAdmins === 0) throw new ForbiddenException('Phải duy trì ít nhất một SYSADMIN đang hoạt động');
    }
  }

  private async audit(actor: AdminActor, action: string, detail: string) {
    try {
      await this.prisma.appLog.create({
        data: { userId: actor.id, username: actor.username, tenantId: actor.tenantId, action, detail },
      });
    } catch {
      // Account changes should not be reported as failed after they have committed.
    }
  }

  private requiredText(value: unknown, label: string, maxLength: number) {
    if (typeof value !== 'string' || !value.trim() || value.trim().length > maxLength) {
      throw new BadRequestException(`${label} không hợp lệ`);
    }
    return value.trim();
  }

  private passwordValue(value: unknown) {
    if (typeof value !== 'string' || value.length < 8 || value.length > 128) {
      throw new BadRequestException('Mật khẩu phải có từ 8 đến 128 ký tự');
    }
    return value;
  }

  private roleValue(value: unknown): ManageableRole {
    if (typeof value !== 'string' || !manageableRoles.includes(value as ManageableRole)) {
      throw new BadRequestException('Vai trò phải là SYSADMIN, ADMIN hoặc STAFF');
    }
    return value as ManageableRole;
  }

  private tenantIdValue(value: unknown) {
    const tenantId = typeof value === 'number' ? value : Number(value);
    if (!Number.isInteger(tenantId) || tenantId < 1) throw new BadRequestException('Đơn vị không hợp lệ');
    return tenantId;
  }

  private dateValue(value: unknown): Date | null {
    if (value == null || value === '') return null;
    if (typeof value !== 'string') throw new BadRequestException('Thời hạn tài khoản không hợp lệ');
    const date = new Date(value);
    if (Number.isNaN(date.getTime())) throw new BadRequestException('Thời hạn tài khoản không hợp lệ');
    return date;
  }

  private validateExpiry(expiresAt: Date | null) {
    if (expiresAt && expiresAt <= new Date()) throw new BadRequestException('Thời hạn phải nằm trong tương lai');
  }
}