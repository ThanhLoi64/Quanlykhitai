import {
  BadGatewayException,
  BadRequestException,
  HttpException,
  HttpStatus,
  Injectable,
  ServiceUnavailableException,
  UnauthorizedException,
} from '@nestjs/common';
import { PrismaService } from '../prisma/prisma.service';
import { JwtService } from '@nestjs/jwt';
import * as bcrypt from 'bcrypt';
import { ConflictException, ForbiddenException } from '@nestjs/common';
import { CreateChildAccountDto } from './dto/create-child-account.dto';

type TenantNode = { id: number; parentId: number | null };

function getDescendantTenantIds(tenants: TenantNode[], ancestorId: number) {
  const childrenByParent = new Map<number, number[]>();
  for (const tenant of tenants) {
    if (tenant.parentId === null) continue;
    const children = childrenByParent.get(tenant.parentId) ?? [];
    children.push(tenant.id);
    childrenByParent.set(tenant.parentId, children);
  }

  const descendants = new Set<number>();
  const pending = [...(childrenByParent.get(ancestorId) ?? [])];
  while (pending.length > 0) {
    const tenantId = pending.pop()!;
    if (descendants.has(tenantId)) continue;
    descendants.add(tenantId);
    pending.push(...(childrenByParent.get(tenantId) ?? []));
  }
  return descendants;
}


@Injectable()
export class AuthService {


constructor(
  private prisma: PrismaService,
  private jwtService: JwtService,
) {
}

async getProfile(userId: number) {
  const user = await this.prisma.user.findUnique({
    where: { id: userId },
    select: {
      id: true,
      username: true,
      fullName: true,
      avatarUrl: true,
      role: true,
      tenantId: true,
      mustChangePassword: true,
    },
  });
  if (!user) throw new UnauthorizedException('Tài khoản không tồn tại');
  return user;
}

async updateProfile(
  userId: number,
  body: { fullName?: string; removeAvatar?: string },
  avatar?: any,
) {
  const fullName = body.fullName?.trim();
  if (!fullName) throw new BadRequestException('Vui lòng nhập tên hiển thị');
  if (fullName.length > 150) {
    throw new BadRequestException('Tên hiển thị không được vượt quá 150 ký tự');
  }

  const existing = await this.prisma.user.findUnique({
    where: { id: userId },
    select: { id: true },
  });
  if (!existing) throw new UnauthorizedException('Tài khoản không tồn tại');

  const uploadedAvatar = avatar ? await this.uploadProfileAvatar(userId, avatar) : undefined;
  const updated = await this.prisma.user.update({
    where: { id: userId },
    data: {
      fullName,
      ...(uploadedAvatar
        ? { avatarUrl: uploadedAvatar }
        : body.removeAvatar === 'true'
          ? { avatarUrl: null }
          : {}),
    },
    select: {
      id: true,
      username: true,
      fullName: true,
      avatarUrl: true,
      role: true,
      tenantId: true,
      mustChangePassword: true,
    },
  });
  return updated;
}

private async uploadProfileAvatar(userId: number, avatar: any): Promise<string> {
  const privateKey = process.env.IMAGEKIT_PRIVATE_KEY?.trim();
  if (!privateKey) {
    throw new ServiceUnavailableException(
      'Chưa cấu hình IMAGEKIT_PRIVATE_KEY nên không thể tải ảnh đại diện lên.',
    );
  }

  const form = new FormData();
  form.append('file', new Blob([avatar.buffer], { type: avatar.mimetype }), avatar.originalname);
  form.append('fileName', `profile-${userId}-${Date.now()}`);
  form.append('folder', '/quan-ly-khi-tai/profiles');

  try {
    const response = await fetch('https://upload.imagekit.io/api/v1/files/upload', {
      method: 'POST',
      headers: {
        Authorization: `Basic ${Buffer.from(`${privateKey}:`).toString('base64')}`,
      },
      body: form,
    });
    if (!response.ok) {
      throw new BadGatewayException('ImageKit từ chối tải ảnh đại diện lên.');
    }
    const result = await response.json() as { url: string };
    if (!result.url) throw new BadGatewayException('ImageKit không trả về đường dẫn ảnh.');
    return result.url;
  } catch (error) {
    if (error instanceof BadGatewayException) throw error;
    throw new BadGatewayException('Không kết nối được ImageKit để tải ảnh đại diện lên.');
  }
}

private async recordLoginEvent(
  userId: number | null,
  username: string,
  tenantId: number,
  action: string,
) {
  try {
    await this.prisma.runWithoutTenant(() =>
      this.prisma.appLog.create({
        data: {
          userId,
          username,
          tenantId,
          action,
          detail: `Tài khoản ${username}`,
        },
      }),
    );
  } catch {
    // Authentication must remain available if audit logging fails.
  }
}

async login(
  username: string,
  password: string,
) {
  const user = await this.prisma.user.findUnique({
    where: {
      username,
    },
  });


  if (!user) {
    await this.recordLoginEvent(null, username, 1, 'Đăng nhập thất bại');
    throw new UnauthorizedException(
      'Sai tài khoản hoặc mật khẩu'
    );
  }


  const checkPassword = await bcrypt.compare(
    password,
    user.password,
  );


  if (!checkPassword) {
    await this.recordLoginEvent(user.id, user.username, user.tenantId, 'Đăng nhập thất bại');
    throw new UnauthorizedException(
      'Sai tài khoản hoặc mật khẩu'
    );
  }

  if (!user.isActive) {
    await this.recordLoginEvent(user.id, user.username, user.tenantId, 'Đăng nhập thất bại');
    throw new HttpException('Tài khoản đã bị khóa', HttpStatus.LOCKED);
  }

  if (user.expiresAt && user.expiresAt <= new Date()) {
    await this.recordLoginEvent(user.id, user.username, user.tenantId, 'Đăng nhập thất bại');
    throw new HttpException('Tài khoản đã hết hạn sử dụng', HttpStatus.GONE);
  }

  await this.prisma.user.update({
    where: { id: user.id },
    data: { lastLoginAt: new Date() },
  });
  if (user.role === 'SYSADMIN') {
    await this.recordLoginEvent(user.id, user.username, user.tenantId, 'Đăng nhập thành công');
  }


  // dữ liệu đưa vào token
  const payload = {
    sub: user.id,
    userId: user.id,
    username: user.username,
    role: user.role,
    tenantId: user.tenantId,
    sessionVersion: user.sessionVersion,
  };


  // tạo JWT
  const accessToken =
    await this.jwtService.signAsync(payload);



  return {

    accessToken,


    user: {
      id: user.id,
      username: user.username,
      fullName: user.fullName,
      avatarUrl: user.avatarUrl,
      role: user.role,
      tenantId: user.tenantId,
      mustChangePassword: user.mustChangePassword,
    },

  };

}

async getChildWeaponSummary(user: { tenantId: number; role: string }) {
  const visibleRoles: Record<string, string[]> = {
    SYSADMIN: ['ADMIN', 'STAFF', 'USER'],
    ADMIN: ['STAFF', 'USER'],
    STAFF: ['USER'],
  };
  const roles = visibleRoles[user.role];
  if (!roles) return [];

  return this.prisma.runWithoutTenant(async () => {
    const tenants = await this.prisma.tenant.findMany({
      select: { id: true, name: true, parentId: true, displayOrder: true },
    });
    const visibleTenantIds = user.role === 'SYSADMIN'
      ? tenants.map((tenant) => tenant.id)
      : [...getDescendantTenantIds(tenants, user.tenantId)];
    if (visibleTenantIds.length === 0) return [];

    const childUsers = await this.prisma.user.findMany({
        where: { role: { in: roles as any }, tenantId: { in: visibleTenantIds } },
        select: { username: true, fullName: true, role: true, tenantId: true },
      });
    const childIds = [...new Set(childUsers.map((account) => account.tenantId))].sort(
      (leftId, rightId) => {
        const left = tenants.find((tenant) => tenant.id === leftId);
        const right = tenants.find((tenant) => tenant.id === rightId);
        return (left?.displayOrder ?? 0) - (right?.displayOrder ?? 0) || leftId - rightId;
      },
    );
    if (childIds.length === 0) return [];

    const [products, ammunition] = await Promise.all([
      this.prisma.product.findMany({
        where: { tenantId: { in: childIds } },
        include: {
          category: true,
          details: { include: { owner: true, warehouse: true } },
        },
      }),
      this.prisma.ammunition.findMany({
        where: { tenantId: { in: childIds } },
        include: { product: { include: { category: true } } },
      }),
    ]);

    return childIds.map((tenantId) => {
      const tenant = tenants.find((item) => item.id === tenantId)!;
      return {
        tenantId,
        parentId: tenant.parentId,
        tenantName: tenant.name,
        accounts: childUsers.filter((item) => item.tenantId === tenantId),
        totalWeapons: products
          .filter((item) => item.tenantId === tenantId)
          .reduce((total, item) => total + item.details.length, 0),
        products: products.filter((item) => item.tenantId === tenantId),
        ammunition: ammunition.filter((item) => item.tenantId === tenantId),
      };
    });
  });
}

async reorderChildTenants(user: { role: string }, tenantIds: unknown) {
  if (user.role !== 'SYSADMIN') {
    throw new ForbiddenException('Chỉ SYSADMIN được sắp xếp thứ tự đơn vị toàn hệ thống');
  }
  if (
    !Array.isArray(tenantIds) ||
    !tenantIds.every((id) => Number.isInteger(id) && id > 0) ||
    new Set(tenantIds).size !== tenantIds.length
  ) {
    throw new BadRequestException('Danh sách tenantIds không hợp lệ');
  }

  return this.prisma.runWithoutTenant(async () => {
    const users = await this.prisma.user.findMany({
      where: { role: { in: ['ADMIN', 'STAFF', 'USER'] as any } },
      select: { tenantId: true },
    });
    const allowedIds = new Set(users.map((account) => account.tenantId));
    if (
      tenantIds.length !== allowedIds.size ||
      tenantIds.some((id) => !allowedIds.has(id))
    ) {
      throw new BadRequestException('Danh sách đơn vị đã thay đổi. Hãy tải lại trang rồi thử lại.');
    }

    await this.prisma.$transaction(
      tenantIds.map((id, displayOrder) =>
        this.prisma.$executeRaw`
          UPDATE "Tenant" SET "displayOrder" = ${displayOrder} WHERE "id" = ${id}
        `,
      ),
    );
    return { success: true };
  });
}

async getChildAccounts(user: { tenantId: number; role: string }) {
  const visibleRoles: Record<string, string[]> = {
    SYSADMIN: ['ADMIN', 'STAFF', 'USER'],
    ADMIN: ['STAFF', 'USER'],
    STAFF: ['USER'],
  };
  const roles = visibleRoles[user.role];
  if (!roles) return [];

  return this.prisma.runWithoutTenant(async () => {
    const tenants = await this.prisma.tenant.findMany({
      select: { id: true, name: true, parentId: true },
    });
    const visibleTenantIds = user.role === 'SYSADMIN'
      ? tenants.map((tenant) => tenant.id)
      : [...getDescendantTenantIds(tenants, user.tenantId)];
    if (visibleTenantIds.length === 0) return [];

    const accounts = await this.prisma.user.findMany({
      where: {
        role: { in: roles as any },
        tenantId: { in: visibleTenantIds },
      },
      select: { id: true, username: true, fullName: true, role: true, tenantId: true, isActive: true },
      orderBy: { username: 'asc' },
    });

    return accounts.map((account) => ({
      ...account,
      tenantName: tenants.find((tenant) => tenant.id === account.tenantId)?.name,
    }));
  });
}

async createChildAccount(user: { id: number; tenantId: number; role: string }, dto: CreateChildAccountDto) {
  if (user.role !== 'SYSADMIN') {
    throw new ForbiddenException('Chỉ tài khoản SYSADMIN được tạo tài khoản');
  }
  const childRole = ({ SYSADMIN: 'ADMIN', ADMIN: 'STAFF', STAFF: 'USER' } as Record<string, string>)[user.role];
  if (!childRole) throw new ForbiddenException('Tài khoản này không được tạo tài khoản con');

  return this.prisma.runWithoutTenant(async () => {
    const existing = await this.prisma.user.findUnique({ where: { username: dto.username } });
    if (existing) throw new ConflictException('Tên tài khoản đã tồn tại');

    const tenant = await this.prisma.tenant.create({
      data: { name: `${dto.username} tenant`, parentId: user.tenantId },
    });
    const password = await bcrypt.hash(dto.password, 10);
    return this.prisma.user.create({
      data: {
        username: dto.username,
        password,
        fullName: dto.fullName,
        role: childRole as any,
        tenantId: tenant.id,
        parentUserId: user.id,
        mustChangePassword: true,
      },
      select: {
        id: true,
        username: true,
        fullName: true,
        role: true,
        tenantId: true,
        isActive: true,
        mustChangePassword: true,
      },
    });
  });
}

async changePassword(
  userId: number,
  currentPassword: unknown,
  newPassword: unknown,
) {
  if (typeof currentPassword !== 'string' || typeof newPassword !== 'string' || newPassword.length < 8 || newPassword.length > 128) {
    throw new BadRequestException('Mật khẩu mới phải có từ 8 đến 128 ký tự');
  }

  return this.prisma.runWithoutTenant(async () => {
    const user = await this.prisma.user.findUnique({ where: { id: userId } });
    if (!user || !(await bcrypt.compare(currentPassword, user.password))) {
      throw new UnauthorizedException('Mật khẩu hiện tại không chính xác');
    }

    const sessionVersion = user.sessionVersion + 1;
    await this.prisma.user.update({
      where: { id: userId },
      data: {
        password: await bcrypt.hash(newPassword, 10),
        mustChangePassword: false,
        sessionVersion: { increment: 1 },
      },
    });
    await this.recordLoginEvent(user.id, user.username, user.tenantId, 'Đổi mật khẩu');

    const accessToken = await this.jwtService.signAsync({
      sub: user.id,
      userId: user.id,
      username: user.username,
      role: user.role,
      tenantId: user.tenantId,
      sessionVersion,
    });

    return {
      accessToken,
      user: {
        id: user.id,
        username: user.username,
        fullName: user.fullName,
        avatarUrl: user.avatarUrl,
        role: user.role,
        tenantId: user.tenantId,
        mustChangePassword: false,
      },
    };
  });
}
}