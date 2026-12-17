import {
  BadRequestException,
  ForbiddenException,
  Injectable,
  NotFoundException,
  UnauthorizedException,
} from '@nestjs/common';
import { PrismaService } from '../prisma/prisma.service';
import { CreateCollectiveRegistrationDto } from './dto/create-collective-registration.dto';

@Injectable()
export class CollectiveRegistrationService {
  constructor(private readonly prisma: PrismaService) {}

  private getTenantId() {
    const tenantId = this.prisma.getCurrentTenantId();
    if (!tenantId) {
      throw new UnauthorizedException('Yêu cầu đăng nhập với tenant hợp lệ');
    }
    return tenantId;
  }

  async findAll(
    page = 1,
    limit = 1,
    user?: { tenantId: number; role: string },
    requestedTenantId?: number,
  ) {
    const currentPage = Math.max(1, page);
    const pageSize = Math.min(100, Math.max(1, limit));
    const tenantId = this.getTenantId();
    const selectedTenantId = requestedTenantId ?? tenantId;
    if (!Number.isInteger(selectedTenantId) || selectedTenantId <= 0) {
      throw new BadRequestException('Tài khoản được chọn không hợp lệ');
    }

    let allItems: Awaited<
      ReturnType<CollectiveRegistrationService['findTenantRegistrations']>
    >;
    if (selectedTenantId === tenantId) {
      allItems = await this.findTenantRegistrations(tenantId);
    } else {
      if (!user) throw new ForbiddenException('Không có quyền xem dữ liệu đơn vị này');

      allItems = await this.prisma.runWithoutTenant(async () => {
        const tenants = await this.prisma.tenant.findMany({
          select: { id: true, parentId: true },
        });
        const visibleRoles: Record<string, string[]> = {
          SYSADMIN: ['ADMIN', 'STAFF', 'USER'],
          ADMIN: ['STAFF', 'USER'],
          STAFF: ['USER'],
        };
        const allowedTenantIds =
          user.role === 'SYSADMIN'
            ? new Set(tenants.map((tenant) => tenant.id))
            : this.getDescendantTenantIds(tenants, tenantId);
        const allowedRoles = visibleRoles[user.role] || [];
        if (
          !allowedRoles.length ||
          !allowedTenantIds.has(selectedTenantId)
        ) {
          throw new ForbiddenException('Không có quyền xem dữ liệu đơn vị này');
        }

        return this.findTenantRegistrations(selectedTenantId);
      });
    }

    const grouped = new Map<number, typeof allItems>();
    for (const item of allItems) {
      const group = grouped.get(item.detailId) ?? [];
      group.push(item);
      grouped.set(item.detailId, group);
    }
    const groups = [...grouped.values()];
    const total = groups.length;
    const items = groups
      .slice((currentPage - 1) * pageSize, currentPage * pageSize)
      .flat();

    return { items, total, page: currentPage, pageSize };
  }

  private getDescendantTenantIds(
    tenants: Array<{ id: number; parentId: number | null }>,
    parentTenantId: number,
  ) {
    const descendants = new Set<number>();
    const pending = [parentTenantId];
    while (pending.length > 0) {
      const currentId = pending.pop()!;
      for (const tenant of tenants) {
        if (tenant.parentId !== currentId || descendants.has(tenant.id)) continue;
        descendants.add(tenant.id);
        pending.push(tenant.id);
      }
    }
    return descendants;
  }

  private async findTenantRegistrations(tenantId: number) {
    return this.prisma.collectiveRegistration.findMany({
      where: { tenantId },
      include: {
        owner: {
          select: {
            id: true,
            fullName: true,
            rank: true,
            position: true,
            department: true,
          },
        },
        detail: {
          select: {
            id: true,
            productId: true,
            serialNumber: true,
            status: true,
            accessory: true,
            equipment: true,
            militaryEquipment: true,
            product: { select: { name: true, image: true } },
          },
        },
      },
      orderBy: { id: 'desc' },
    });
  }

  async findFormOptions() {
    const [owners, products, inventories] = await Promise.all([
      this.prisma.owner.findMany({
        select: {
          id: true,
          fullName: true,
          rank: true,
          position: true,
          department: true,
        },
        orderBy: { id: 'desc' },
      }),
      this.prisma.product.findMany({
        select: { id: true, name: true, image: true },
      }),
      this.prisma.productDetail.findMany({
        where: {
          OR: [
            { status: 'IN_STOCK' },
            { collectiveRegistrations: { some: {} } },
          ],
        },
        select: {
          id: true,
          productId: true,
          serialNumber: true,
          status: true,
        },
        orderBy: { id: 'desc' },
      }),
    ]);
    const departments = [
      ...new Set(
        owners
          .map((owner) => owner.department?.trim())
          .filter((department): department is string => Boolean(department)),
      ),
    ].sort((a, b) => a.localeCompare(b, 'vi'));

    return { owners, departments, products, inventories };
  }

  async create(dto: CreateCollectiveRegistrationDto) {
    const tenantId = this.getTenantId();
    const department = dto.department?.trim();
    const members = dto.members;
    if (
      !department ||
      !Array.isArray(members) ||
      members.length === 0 ||
      !Number.isInteger(dto.detailId)
    ) {
      throw new BadRequestException('Thông tin đăng ký không hợp lệ');
    }

    const ownerIds = members.map((member) => member.ownerId);
    if (
      ownerIds.some((ownerId) => !Number.isInteger(ownerId)) ||
      new Set(ownerIds).size !== ownerIds.length ||
      members.some((member) => !member.assignedSection?.trim())
    ) {
      throw new BadRequestException('Danh sách quân nhân không hợp lệ');
    }

    const [matchingOwners, detail] = await Promise.all([
      this.prisma.owner.findMany({
        where: { id: { in: ownerIds }, department },
        select: { id: true },
      }),
      this.prisma.productDetail.findUnique({ where: { id: dto.detailId } }),
    ]);
    if (matchingOwners.length !== ownerIds.length) {
      throw new BadRequestException(
        'Vui lòng chỉ chọn quân nhân thuộc đơn vị đã chọn',
      );
    }
    if (!detail || !['IN_STOCK', 'ISSUED'].includes(detail.status)) {
      throw new BadRequestException('Khí tài không thể biên chế');
    }
    if (detail.status === 'ISSUED') {
      const collectiveCount = await this.prisma.collectiveRegistration.count({
        where: { detailId: dto.detailId },
      });
      if (collectiveCount === 0) {
        throw new BadRequestException('Khí tài không còn trong kho');
      }
    }

    const existingRows = await this.prisma.collectiveRegistration.findMany({
      where: { ownerId: { in: ownerIds }, detailId: dto.detailId },
      select: { ownerId: true },
    });
    if (existingRows.length > 0) {
      throw new BadRequestException(
        'Một hoặc nhiều quân nhân đã được biên chế khí tài này',
      );
    }

    return this.prisma.$transaction(async (tx) => {
      const created = await tx.collectiveRegistration.createMany({
        data: members.map((member) => ({
          department,
          ownerId: member.ownerId,
          assignedSection: member.assignedSection.trim(),
          detailId: dto.detailId,
          tenantId,
        })),
      });
      if (detail.status === 'IN_STOCK') {
        await tx.productDetail.update({
          where: { id_tenantId: { id: dto.detailId, tenantId } },
          data: {
            status: 'ISSUED',
            ownerId: null,
            accessory: dto.accessory || null,
            equipment: dto.equipment || null,
            militaryEquipment: dto.militaryEquipment || null,
          },
        });
      } else {
        await tx.productDetail.update({
          where: { id_tenantId: { id: dto.detailId, tenantId } },
          data: {
            accessory: dto.accessory || null,
            equipment: dto.equipment || null,
            militaryEquipment: dto.militaryEquipment || null,
          },
        });
      }
      return { created: created.count };
    });
  }

  async update(id: number, dto: Partial<CreateCollectiveRegistrationDto>) {
    const tenantId = this.getTenantId();
    const existing = await this.prisma.collectiveRegistration.findUnique({
      where: { id },
    });
    if (!existing) {
      throw new NotFoundException('Không tìm thấy đăng ký biên chế tập thể');
    }

    const department = dto.department?.trim() ?? existing.department;
    const member = dto.members?.[0];
    const ownerId = member?.ownerId ?? existing.ownerId;
    const assignedSection =
      member?.assignedSection?.trim() ?? existing.assignedSection;
    const detailId = dto.detailId ?? existing.detailId;
    if (!department || !ownerId || !assignedSection) {
      throw new BadRequestException(
        'Cần chọn quân nhân và nhập bộ phận được biên chế',
      );
    }

    const owner = await this.prisma.owner.findFirst({
      where: { id: ownerId, department },
    });
    if (!owner) {
      throw new BadRequestException(
        'Quân nhân không thuộc đơn vị đã chọn',
      );
    }

    if (detailId !== existing.detailId) {
      const detail = await this.prisma.productDetail.findUnique({
        where: { id: detailId },
      });
      if (!detail) {
        throw new BadRequestException('Không tìm thấy khí tài');
      }
      if (detail.status === 'ISSUED') {
        const collectiveCount =
          await this.prisma.collectiveRegistration.count({
            where: { detailId },
          });
        if (collectiveCount === 0) {
          throw new BadRequestException('Khí tài không còn trong kho');
        }
      } else if (detail.status !== 'IN_STOCK') {
        throw new BadRequestException('Khí tài không thể biên chế');
      }
    }

    return this.prisma.$transaction(async (tx) => {
      if (detailId !== existing.detailId) {
        await tx.productDetail.update({
          where: { id_tenantId: { id: detailId, tenantId } },
          data: { status: 'ISSUED', ownerId: null },
        });
      }
      await tx.productDetail.update({
        where: { id_tenantId: { id: detailId, tenantId } },
        data: {
          accessory: dto.accessory ?? undefined,
          equipment: dto.equipment ?? undefined,
          militaryEquipment: dto.militaryEquipment ?? undefined,
        },
      });

      const updated = await tx.collectiveRegistration.update({
        where: { id_tenantId: { id, tenantId } },
        data: { department, ownerId, assignedSection, detailId },
        include: {
          owner: true,
          detail: { include: { product: true } },
        },
      });
      if (detailId !== existing.detailId) {
        const [remainingCollectiveRows, personalRegistration] =
          await Promise.all([
            tx.collectiveRegistration.count({
              where: { detailId: existing.detailId },
            }),
            tx.registration.findFirst({
              where: { detailId: existing.detailId },
              select: { id: true },
            }),
          ]);
        if (remainingCollectiveRows === 0 && !personalRegistration) {
          await tx.productDetail.update({
            where: { id_tenantId: { id: existing.detailId, tenantId } },
            data: { status: 'IN_STOCK' },
          });
        }
      }
      return updated;
    });
  }

  async remove(id: number) {
    const tenantId = this.getTenantId();
    const existing = await this.prisma.collectiveRegistration.findUnique({
      where: { id },
    });
    if (!existing) {
      throw new NotFoundException('Không tìm thấy đăng ký biên chế tập thể');
    }

    return this.prisma.$transaction(async (tx) => {
      const removed = await tx.collectiveRegistration.delete({
        where: { id_tenantId: { id, tenantId } },
      });
      const [remainingCollectiveRows, personalRegistration] = await Promise.all([
        tx.collectiveRegistration.count({
          where: { detailId: existing.detailId },
        }),
        tx.registration.findFirst({
          where: { detailId: existing.detailId },
          select: { id: true },
        }),
      ]);
      if (remainingCollectiveRows === 0 && !personalRegistration) {
        await tx.productDetail.update({
          where: { id_tenantId: { id: existing.detailId, tenantId } },
          data: { status: 'IN_STOCK' },
        });
      }
      return removed;
    });
  }
}
