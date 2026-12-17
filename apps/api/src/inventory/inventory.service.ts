import { BadRequestException, Injectable } from "@nestjs/common";
import { PrismaService } from "../prisma/prisma.service";
import { CreateInventoryDto } from "./dto/create-inventory.dto";
import { UpdateInventoryDto } from "./dto/update-inventory.dto";
import { ImportInventoryItemDto } from "./dto/import-inventory.dto";
import {
  CreateTransferBatchDto,
  CreateTransferDto,
  MoveInventoryWarehouseDto,
} from './dto/create-transfer.dto';
import { UserRole } from '@prisma/client';
import { randomUUID } from 'crypto';

type TenantNode = { id: number; parentId: number | null };

function isAmmunitionCategory(categoryName: string) {
  return /đạn|dan duoc|ammunition/i.test(categoryName);
}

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

const approverRolesBySenderRole: Record<string, UserRole[]> = {
  ADMIN: [UserRole.SYSADMIN],
  STAFF: [UserRole.ADMIN],
  USER: [UserRole.STAFF],
};

async function findDirectApprover(
  prisma: any,
  sender: { id: number; role: string; tenantId: number; parentUserId?: number | null },
) {
  const allowedRoles = approverRolesBySenderRole[sender.role] || [];
  if (allowedRoles.length === 0) return null;

  if (sender.parentUserId) {
    return prisma.user.findFirst({
      where: {
        id: sender.parentUserId,
        role: { in: allowedRoles },
        isActive: true,
      },
      select: { id: true, tenantId: true, role: true },
    });
  }

  const tenant = await prisma.tenant.findUnique({
    where: { id: sender.tenantId },
    select: { parentId: true },
  });
  if (!tenant?.parentId) return null;

  return prisma.user.findFirst({
    where: {
      tenantId: tenant.parentId,
      role: { in: allowedRoles },
      isActive: true,
    },
    select: { id: true, tenantId: true, role: true },
  });
}

function parseImportOrderSignedDate(value?: string | null) {
  if (!value) return null;
  const date = new Date(value);
  const dateOnly = value.match(/^(\d{4})-(\d{2})-(\d{2})$/);
  const hasValidCalendarDate = !dateOnly || (
    date.getUTCFullYear() === Number(dateOnly[1]) &&
    date.getUTCMonth() + 1 === Number(dateOnly[2]) &&
    date.getUTCDate() === Number(dateOnly[3])
  );
  if (Number.isNaN(date.getTime()) || !hasValidCalendarDate) {
    throw new BadRequestException('Ngày ký lệnh nhập không hợp lệ');
  }
  return date;
}

function normalizeProductLabel(value: string) {
  return value.trim().toLocaleLowerCase('vi');
}

function getProductVariantLabel(product: {
  name: string;
  classification?: string | null;
  origin?: string | null;
}) {
  return [product.name, product.classification, product.origin]
    .map((value) => value?.trim())
    .filter(Boolean)
    .join(' · ');
}

@Injectable()
export class InventoryService {
  async incomingTransfers(user: { id: number; username: string }) {
    const tenantId = this.prisma.getCurrentTenantId();
    if (!tenantId) throw new BadRequestException('Tenant không hợp lệ');

    return this.prisma.runWithoutTenant(() =>
      this.prisma.transfer.findMany({
        where: { approvalUserId: user.id, status: 'PENDING' },
        include: {
          product: {
            select: {
              name: true,
              unit: true,
              classification: true,
              category: { select: { name: true } },
            },
          },
          productDetail: {
            select: { serialNumber: true, warehouse: { select: { name: true } } },
          },
          ammunition: { select: { batch: true, unit: true, warehouse: { select: { name: true } } } },
        },
        orderBy: { createdAt: 'desc' },
      }).then(async (transfers) => {
        const [senders, recipients, warehouses] = await Promise.all([
          this.prisma.user.findMany({
            where: { tenantId: { in: [...new Set(transfers.map((transfer) => transfer.fromTenantId))] } },
            select: { tenantId: true, username: true },
          }),
          this.prisma.user.findMany({
            where: { tenantId: { in: [...new Set(transfers.map((transfer) => transfer.toTenantId))] } },
            select: { id: true, username: true },
          }),
          this.prisma.warehouse.findMany({
            where: {
              id: {
                in: [...new Set(
                  transfers
                    .map((transfer) => transfer.toWarehouseId)
                    .filter((id): id is number => typeof id === 'number'),
                )],
              },
            },
            select: { id: true, name: true },
          }),
        ]);
        return transfers.map((transfer) => ({
          ...transfer,
          fromUsername: senders.find((sender) => sender.tenantId === transfer.fromTenantId)?.username,
          toUsername: recipients.find((recipient) => recipient.id === (transfer as typeof transfer & { toUserId?: number }).toUserId)?.username,
          approvalUsername: user.username,
          fromWarehouseName: transfer.fromWarehouseName || transfer.productDetail?.warehouse?.name || transfer.ammunition?.warehouse?.name,
          toWarehouseName: transfer.toWarehouseName || warehouses.find((warehouse) => warehouse.id === transfer.toWarehouseId)?.name,
        }));
      }),
    );
  }

  async approvalHistory(user: { id: number; username: string }) {
    const tenantId = this.prisma.getCurrentTenantId();
    if (!tenantId) throw new BadRequestException('Tenant không hợp lệ');

    return this.prisma.runWithoutTenant(async () => {
      const transfers = await this.prisma.transfer.findMany({
        where: {
          approvalUserId: user.id,
          status: { in: ['ACCEPTED', 'REJECTED'] },
        },
        include: {
          product: {
            select: {
              name: true,
              unit: true,
              classification: true,
              category: { select: { name: true } },
            },
          },
          productDetail: {
            select: { serialNumber: true, warehouse: { select: { name: true } } },
          },
          ammunition: { select: { batch: true, unit: true, warehouse: { select: { name: true } } } },
        },
        orderBy: { updatedAt: 'desc' },
      });
      const tenantIds = [...new Set(
        transfers.flatMap((transfer) => [transfer.fromTenantId, transfer.toTenantId]),
      )];
      const userIds = [...new Set(
        transfers
          .map((transfer) => (transfer as typeof transfer & { toUserId?: number }).toUserId)
          .filter((id): id is number => typeof id === 'number'),
      )];
      const warehouseIds = [...new Set(
        transfers
          .map((transfer) => transfer.toWarehouseId)
          .filter((id): id is number => typeof id === 'number'),
      )];
      const [users, tenants, warehouses] = await Promise.all([
        this.prisma.user.findMany({
          where: { id: { in: userIds } },
          select: { id: true, username: true },
        }),
        this.prisma.user.findMany({
          where: { tenantId: { in: tenantIds } },
          select: { tenantId: true, username: true },
        }),
        this.prisma.warehouse.findMany({
          where: { id: { in: warehouseIds } },
          select: { id: true, name: true },
        }),
      ]);

      return transfers.map((transfer) => ({
        ...transfer,
        fromUsername: tenants.find((account) => account.tenantId === transfer.fromTenantId)?.username,
        toUsername: users.find((account) => account.id === (transfer as typeof transfer & { toUserId?: number }).toUserId)?.username,
        approvalUsername: user.username,
        fromWarehouseName: transfer.fromWarehouseName || (
          transfer.status === 'ACCEPTED'
            ? undefined
            : transfer.productDetail?.warehouse?.name || transfer.ammunition?.warehouse?.name
        ),
        toWarehouseName: transfer.toWarehouseName || warehouses.find((warehouse) => warehouse.id === transfer.toWarehouseId)?.name,
      }));
    });
  }

  async outgoingTransfers() {
    const tenantId = this.prisma.getCurrentTenantId();
    if (!tenantId) throw new BadRequestException('Tenant không hợp lệ');

    const transfers = await this.prisma.transfer.findMany({
      where: { fromTenantId: tenantId },
      include: {
        product: { select: { name: true, unit: true } },
        productDetail: { select: { serialNumber: true, warehouse: { select: { name: true } } } },
        ammunition: { select: { batch: true, unit: true, warehouse: { select: { name: true } } } },
      },
      orderBy: { createdAt: 'desc' },
    });

    return this.prisma.runWithoutTenant(async () => {
      const userIds = transfers.flatMap((transfer) => {
        const transferData = transfer as typeof transfer & { approvalUserId: number; toUserId?: number };
        return [transferData.approvalUserId, transferData.toUserId];
      }).filter(Boolean) as number[];
      const warehouseIds = transfers
        .map((transfer) => transfer.toWarehouseId)
        .filter((id): id is number => typeof id === 'number');
      const [users, warehouses, sourceUser] = await Promise.all([
        this.prisma.user.findMany({ where: { id: { in: userIds } }, select: { id: true, username: true } }),
        this.prisma.warehouse.findMany({ where: { id: { in: warehouseIds } }, select: { id: true, name: true } }),
        this.prisma.user.findFirst({ where: { tenantId, role: { not: UserRole.SYSADMIN } }, select: { username: true }, orderBy: { id: 'asc' } }),
      ]);
      return transfers.map((transfer) => ({
        ...transfer,
        fromUsername: sourceUser?.username,
        toUsername: users.find((user) => user.id === (transfer as typeof transfer & { toUserId?: number }).toUserId)?.username,
        approvalUsername: transfer.approvalTenantId === transfer.fromTenantId
          ? 'Không cần phê duyệt'
          : users.find((user) => user.id === (transfer as typeof transfer & { approvalUserId: number }).approvalUserId)?.username,
        fromWarehouseName: transfer.fromWarehouseName || (
          transfer.status === 'ACCEPTED'
            ? undefined
            : transfer.productDetail?.warehouse?.name || transfer.ammunition?.warehouse?.name
        ),
        toWarehouseName: transfer.toWarehouseName || warehouses.find((warehouse) => warehouse.id === transfer.toWarehouseId)?.name,
      }));
    });
  }

  async respondToTransfer(
    user: { id: number; tenantId: number },
    id: number,
    accepted: boolean,
    reason?: string,
    transaction?: any,
    transactionTenantId?: number,
  ) {
    const tenantId = transactionTenantId ?? this.prisma.getCurrentTenantId();
    if (!tenantId) throw new BadRequestException('Tenant không hợp lệ');

    const respond = async (tx: any) => {
        const transfer = await tx.transfer.findFirst({
          where: { id, approvalUserId: user.id, approvalTenantId: tenantId, status: 'PENDING' },
        });
        if (!transfer) throw new BadRequestException('Phiếu chuyển không tồn tại hoặc đã xử lý');

        if (!accepted) {
          const rejectionReason = reason?.trim();
          if (!rejectionReason) {
            throw new BadRequestException('Vui lòng nhập lý do từ chối');
          }
          if (rejectionReason.length > 1000) {
            throw new BadRequestException('Lý do từ chối không được vượt quá 1000 ký tự');
          }
          return tx.transfer.update({
            where: { id },
            data: { status: 'REJECTED', note: rejectionReason },
          });
        }

        const sourceProduct = await tx.product.findUnique({
          where: { id: transfer.productId },
          include: { category: true },
        });
        if (!sourceProduct) throw new BadRequestException('Khí tài nguồn không tồn tại');

        const destinationTenantId = transfer.toTenantId;

        if (transfer.ammunitionId) {
          const sourceAmmunition = await tx.ammunition.findUnique({ where: { id: transfer.ammunitionId } });
          if (!sourceAmmunition || sourceAmmunition.quantity < transfer.quantity) {
            throw new BadRequestException('Số lượng đạn trong kho không đủ để phê duyệt');
          }

          let targetCategory = await tx.category.findFirst({
            where: { tenantId: destinationTenantId, name: { equals: sourceProduct.category.name, mode: 'insensitive' } },
          });
          if (!targetCategory) {
            targetCategory = await tx.category.create({
              data: { name: sourceProduct.category.name, description: sourceProduct.category.description, tenantId: destinationTenantId },
            });
          }

          let targetProduct = await tx.product.findFirst({
            where: { tenantId: destinationTenantId, name: sourceProduct.name, categoryId: targetCategory.id },
          });
          if (!targetProduct) {
            targetProduct = await tx.product.create({
              data: {
                name: sourceProduct.name,
                unit: sourceProduct.unit,
                classification: sourceProduct.classification,
                quantity: 0,
                storageLocation: sourceProduct.storageLocation,
                note: sourceProduct.note,
                categoryId: targetCategory.id,
                tenantId: destinationTenantId,
              },
            });
          }

          const targetAmmunition = await tx.ammunition.findFirst({
            where: { tenantId: destinationTenantId, productId: targetProduct.id, batch: sourceAmmunition.batch },
          });
          if (targetAmmunition) {
            await tx.ammunition.update({
              where: { id: targetAmmunition.id },
              data: {
                quantity: { increment: transfer.quantity },
                warehouseId: transfer.toWarehouseId ?? null,
              },
            });
          } else {
            await tx.ammunition.create({
              data: {
                productId: targetProduct.id,
                batch: sourceAmmunition.batch,
                unit: sourceAmmunition.unit,
                quantity: transfer.quantity,
                productionYear: sourceAmmunition.productionYear,
                warehouseId: transfer.toWarehouseId ?? null,
                tenantId: destinationTenantId,
              },
            });
          }
          await tx.ammunition.update({ where: { id: sourceAmmunition.id }, data: { quantity: { decrement: transfer.quantity } } });
          return tx.transfer.update({ where: { id }, data: { status: 'ACCEPTED' } });
        }

        let targetCategory = await tx.category.findFirst({
          where: {
            tenantId: destinationTenantId,
            name: { equals: sourceProduct.category.name, mode: 'insensitive' },
          },
        });
        if (!targetCategory) {
          targetCategory = await tx.category.create({
            data: {
              name: sourceProduct.category.name,
              description: sourceProduct.category.description,
              tenantId: destinationTenantId,
            },
          });
        }

        let targetProduct = await tx.product.findFirst({
          where: { tenantId: destinationTenantId, name: sourceProduct.name, categoryId: targetCategory.id },
        });
        if (!targetProduct) {
          targetProduct = await tx.product.create({
            data: {
              name: sourceProduct.name,
              unit: sourceProduct.unit,
              classification: sourceProduct.classification,
              quantity: 0,
              storageLocation: sourceProduct.storageLocation,
              note: sourceProduct.note,
              categoryId: targetCategory.id,
              tenantId: destinationTenantId,
            },
          });
        }

        await tx.productDetail.update({
          where: { id: transfer.productDetailId },
          data: {
            tenantId: destinationTenantId,
            productId: targetProduct.id,
            warehouseId: transfer.toWarehouseId ?? null,
          },
        });
        await tx.product.update({
          where: { id: transfer.productId },
          data: { quantity: { decrement: 1 } },
        });
        await tx.product.update({
          where: { id: targetProduct.id },
          data: { quantity: { increment: 1 } },
        });
        return tx.transfer.update({ where: { id }, data: { status: 'ACCEPTED' } });
    };

    return transaction
      ? respond(transaction)
      : this.prisma.runWithoutTenant(() =>
          this.prisma.$transaction(respond),
        );
  }

  async respondToTransferBatch(
    user: { id: number; tenantId: number },
    batchId: string,
    accepted: boolean,
    reason?: string,
  ) {
    const tenantId = this.prisma.getCurrentTenantId();
    if (!tenantId) throw new BadRequestException('Tenant không hợp lệ');

    return this.prisma.runWithoutTenant(() =>
      this.prisma.$transaction(async (tx: any) => {
        const transfers = await tx.transfer.findMany({
        where: {
          batchId,
          approvalUserId: user.id,
          approvalTenantId: tenantId,
          status: 'PENDING',
        },
        select: { id: true },
        orderBy: { id: 'asc' },
        });
        if (transfers.length === 0) {
          throw new BadRequestException('Phiếu chuyển không tồn tại hoặc đã xử lý');
        }

        const results: unknown[] = [];
        for (const transfer of transfers) {
          results.push(
            await this.respondToTransfer(
              user,
              transfer.id,
              accepted,
              reason,
              tx,
              tenantId,
            ),
          );
        }
        return results;
      }),
    );
  }

  async deleteTransfer(user: { tenantId: number }, id: number) {
    const tenantId = this.prisma.getCurrentTenantId();
    if (!tenantId || tenantId !== user.tenantId) throw new BadRequestException('Tenant không hợp lệ');

    const transfer = await this.prisma.transfer.findFirst({
      where: { id, fromTenantId: tenantId },
      select: { id: true, batchId: true },
    });
    if (!transfer) throw new BadRequestException('Phiếu xuất kho không tồn tại');
    const relatedTransfers = await this.prisma.transfer.findMany({
      where: transfer.batchId
        ? { fromTenantId: tenantId, batchId: transfer.batchId }
        : { id: transfer.id, fromTenantId: tenantId },
      select: { id: true, status: true },
    });
    if (relatedTransfers.some((item) => item.status === 'ACCEPTED')) {
      throw new BadRequestException('Không thể xóa phiếu đã phê duyệt');
    }

    return this.prisma.transfer.deleteMany({
      where: { id: { in: relatedTransfers.map((item) => item.id) }, fromTenantId: tenantId },
    });
  }

  async transferOptions(user: { id: number; role: string }) {
    const sourceTenantId = this.prisma.getCurrentTenantId();
    if (!sourceTenantId) throw new BadRequestException('Tenant không hợp lệ');

    return this.prisma.runWithoutTenant(async () => {
      const [users, warehouses, approvers, tenants] = await Promise.all([
        this.prisma.user.findMany({
          where: { isActive: true, tenantId: { not: sourceTenantId } },
          select: { id: true, tenantId: true, username: true, fullName: true },
          orderBy: { username: 'asc' },
        }),
        this.prisma.warehouse.findMany({
          select: { id: true, name: true, tenantId: true },
          orderBy: { name: 'asc' },
        }),
        this.prisma.user.findMany({
          where: {
            isActive: true,
            role: { in: approverRolesBySenderRole[user.role] || [] },
          },
          select: { id: true, tenantId: true, username: true, fullName: true, role: true },
          orderBy: { username: 'asc' },
        }),
        this.prisma.tenant.findMany({
          select: { id: true, parentId: true },
        }),
      ]);
      const childTenantIds = getDescendantTenantIds(tenants, sourceTenantId);
      const sender = await this.prisma.user.findFirst({
        where: { id: user.id },
        select: { id: true, role: true, tenantId: true, parentUserId: true },
        orderBy: { id: 'asc' },
      });
      const directApprover = sender
        ? await findDirectApprover(this.prisma, sender)
        : null;
      const directApproverId = directApprover?.id;
      const filteredApprovers = directApproverId
        ? approvers.filter((approver) => approver.id === directApproverId)
        : [];

      return {
        recipients: users.map((recipient) => ({
          userId: recipient.id,
          tenantId: recipient.tenantId,
          username: recipient.username,
          fullName: recipient.fullName,
          isChildAccount: childTenantIds.has(recipient.tenantId),
          warehouses: warehouses.filter((warehouse) => warehouse.tenantId === recipient.tenantId),
        })),
        approvers: filteredApprovers,
      };
    });
  }

  async createTransferBatch(user: { id: number; role: string }, dto: CreateTransferBatchDto) {
    if (!Array.isArray(dto.items) || dto.items.length === 0) {
      throw new BadRequestException('Phiếu xuất kho phải có ít nhất một Khí tài');
    }

    const batchId = randomUUID();
    const created: any[] = [];
    const failures: Array<{ index: number; message: string }> = [];
    for (const [index, item] of dto.items.entries()) {
      try {
        const transfer = await this.createTransfer(
          user,
          {
            ...item,
            toWarehouseId: dto.toWarehouseId,
            toUserId: dto.toUserId,
            approvalUserId: dto.approvalUserId,
          },
          batchId,
        );
        created.push(transfer);
      } catch (error) {
        if (!(error instanceof BadRequestException)) throw error;
        const response = error.getResponse();
        const message = typeof response === 'string'
          ? response
          : response && typeof response === 'object' && 'message' in response
            ? response.message
            : error instanceof Error
              ? error.message
              : 'Không thể tạo phiếu xuất kho';
        failures.push({
          index,
          message: Array.isArray(message) ? message.join(', ') : String(message),
        });
      }
    }
    return { batchId, created, failures };
  }

  async createTransfer(
    user: { id: number; role: string },
    dto: CreateTransferDto,
    batchId?: string,
  ) {
    const sourceTenantId = this.prisma.getCurrentTenantId();
    if (!sourceTenantId) throw new BadRequestException('Tenant không hợp lệ');

    const ammunitionId = dto.ammunitionId ? Number(dto.ammunitionId) : undefined;
    const productDetailId = dto.productDetailId ? Number(dto.productDetailId) : undefined;
    const toWarehouseId = dto.toWarehouseId ? Number(dto.toWarehouseId) : undefined;
    const toUserId = Number(dto.toUserId);
    let sourceAmmunition: any = null;

    if (ammunitionId) {
      const quantity = Number(dto.quantity);
      if (!Number.isInteger(ammunitionId) || ammunitionId <= 0) throw new BadRequestException('Lô đạn không hợp lệ');
      if (!Number.isInteger(quantity) || quantity <= 0) throw new BadRequestException('Số lượng đạn phải lớn hơn 0');
      sourceAmmunition = await this.prisma.ammunition.findFirst({
        where: { id: ammunitionId, tenantId: sourceTenantId },
        include: {
          product: true,
          warehouse: { select: { name: true } },
        },
      });
      if (!sourceAmmunition) throw new BadRequestException('Lô đạn không tồn tại');
      if (sourceAmmunition.quantity < quantity) throw new BadRequestException(`Tồn kho chỉ còn ${sourceAmmunition.quantity} ${sourceAmmunition.unit}`);
    } else if (!productDetailId) {
      throw new BadRequestException('Phiếu xuất phải có khí tài hoặc đạn dược');
    }

    const detail = productDetailId
      ? await this.prisma.productDetail.findUnique({
          where: { id: productDetailId },
          select: {
            id: true,
            productId: true,
            status: true,
            warehouse: { select: { name: true } },
          },
        })
      : null;
    if (productDetailId && (!detail || detail.status !== 'IN_STOCK')) throw new BadRequestException('Chỉ được xuất khí tài đang trong kho');

    const [recipient, tenants] = await this.prisma.runWithoutTenant(() =>
      Promise.all([
        this.prisma.user.findFirst({
          where: { id: toUserId, isActive: true },
          select: { id: true, tenantId: true },
        }),
        this.prisma.tenant.findMany({ select: { id: true, parentId: true } }),
      ]),
    );
    if (!recipient) throw new BadRequestException('Tài khoản nhận không hợp lệ');
    if (recipient.tenantId === sourceTenantId) {
      throw new BadRequestException('Đơn vị nhận phải khác đơn vị hiện tại');
    }

    let destination: { id: number; tenantId: number; name: string } | null = null;
    if (toWarehouseId !== undefined) {
      if (!Number.isInteger(toWarehouseId) || toWarehouseId <= 0) {
        throw new BadRequestException('Kho nhận không hợp lệ');
      }
      const destinationRows = await this.prisma.$queryRawUnsafe(
        'SELECT id, "tenantId", name FROM "Warehouse" WHERE id = $1 LIMIT 1',
        toWarehouseId,
      ) as Array<{ id: number; tenantId: number; name: string }>;
      destination = destinationRows[0] || null;
      if (!destination || destination.tenantId !== recipient.tenantId) {
        throw new BadRequestException('Kho nhận không thuộc tài khoản đích');
      }
    }

    console.log('[TRANSFER DEBUG]', {
      sourceTenantId,
      productDetailId,
      ammunitionId,
      requestedWarehouseId: toWarehouseId ?? null,
      destinationTenantId: recipient.tenantId,
    });
    const isChildAccount = getDescendantTenantIds(tenants, sourceTenantId).has(recipient.tenantId);
    let approver: { id: number; tenantId: number } | null = null;
    if (!isChildAccount) {
      const approvalUserId = Number(dto.approvalUserId);
      if (!Number.isInteger(approvalUserId) || approvalUserId <= 0) {
        throw new BadRequestException('Vui lòng chọn tài khoản cấp trên phê duyệt');
      }
      const sender = await this.prisma.runWithoutTenant(() =>
        this.prisma.user.findFirst({
          where: { id: user.id },
          select: { id: true, role: true, tenantId: true, parentUserId: true },
        }),
      );
      const directApprover = sender
        ? await this.prisma.runWithoutTenant(() => findDirectApprover(this.prisma, sender))
        : null;
      approver = directApprover?.id === approvalUserId
        ? directApprover
        : null;
      if (!approver) {
        throw new BadRequestException('Tài khoản phê duyệt phải thuộc cấp trên trực tiếp');
      }
    }

    const pending = await this.prisma.transfer.findFirst({
      where: {
        status: 'PENDING',
        OR: [
          ...(productDetailId ? [{ productDetailId }] : []),
          ...(ammunitionId ? [{ ammunitionId }] : []),
        ],
      },
    });
    if (pending) throw new BadRequestException('Khí tài này đã có phiếu chuyển đang chờ');

    const transfer = await this.prisma.transfer.create({
      data: {
        productId: detail?.productId || sourceAmmunition.productId,
        productDetailId: detail?.id,
        ammunitionId,
        quantity: ammunitionId ? Number(dto.quantity) : 1,
        fromTenantId: sourceTenantId,
        toTenantId: recipient.tenantId,
        toUserId: recipient.id,
        ...(toWarehouseId !== undefined ? { toWarehouseId } : {}),
        fromWarehouseName:
          detail?.warehouse?.name || sourceAmmunition?.warehouse?.name || null,
        toWarehouseName: destination?.name || 'Để ở đơn vị',
        approvalTenantId: approver?.tenantId ?? sourceTenantId,
        approvalUserId: approver?.id ?? user.id,
        batchId,
        tenantId: sourceTenantId,
      },
    });

    if (!isChildAccount) return transfer;

    try {
      return await this.respondToTransfer(
        { id: user.id, tenantId: sourceTenantId },
        transfer.id,
        true,
      );
    } catch (error) {
      await this.prisma.transfer.deleteMany({
        where: { id: transfer.id, fromTenantId: sourceTenantId, status: 'PENDING' },
      });
      throw error;
    }
  }
  async warehouseSummary() {
  const data = await this.prisma.productDetail.groupBy({
    by: ["warehouseId"],
    _count: {
      id: true,
    },
  });

  const warehouses = await this.prisma.warehouse.findMany();

  return data.map((item) => {
    const warehouse = warehouses.find(
      (w) => w.id === item.warehouseId,
    );

    return {
      warehouseId: item.warehouseId,
      warehouseName: warehouse?.name,
      total: item._count.id,
    };
  });
}
  constructor(private prisma: PrismaService) {}

  findAll() {
  return this.prisma.productDetail.findMany({
    include: {
      product: true,
      owner: true,
      warehouse: true,
    },
    orderBy: {
      id: "desc",
    },
  });
}

  async findPage(page = 1, limit = 10, categoryId?: number) {
    const currentPage = Math.max(1, page);
    const pageSize = Math.min(100, Math.max(1, limit));
    const products = await this.prisma.product.findMany({
      select: {
        id: true,
        name: true,
        categoryId: true,
        category: { select: { id: true, name: true } },
      },
    });
    const inventoryProductIds = products
      .filter(
        (product) =>
          !isAmmunitionCategory(product.category.name),
      )
      .map((product) => product.id);
    const selectedProductIds = categoryId
      ? products
          .filter(
            (product) =>
              product.categoryId === categoryId &&
              !isAmmunitionCategory(product.category.name),
          )
          .map((product) => product.id)
      : inventoryProductIds;
    const where = { productId: { in: selectedProductIds } };

    const [items, total] = await Promise.all([
      this.prisma.productDetail.findMany({
        where,
        select: {
          id: true,
          productId: true,
          ownerId: true,
          serialNumber: true,
          importOrder: true,
          importOrderSignedDate: true,
          accessory: true,
          equipment: true,
          militaryEquipment: true,
          status: true,
          warehouseId: true,
          product: {
            select: {
              id: true,
              name: true,
              classification: true,
              origin: true,
              categoryId: true,
              category: { select: { id: true, name: true } },
            },
          },
          warehouse: { select: { id: true, name: true } },
        },
        orderBy: { id: 'desc' },
        skip: (currentPage - 1) * pageSize,
        take: pageSize,
      }),
      this.prisma.productDetail.count({ where }),
    ]);

    return { items, total, page: currentPage, pageSize };
  }

  async findPageOptions() {
    const [products, warehouses] = await Promise.all([
      this.prisma.product.findMany({
        select: {
          id: true,
          name: true,
          classification: true,
          origin: true,
          categoryId: true,
          category: { select: { id: true, name: true } },
        },
      }),
      this.prisma.warehouse.findMany({
        select: { id: true, name: true },
      }),
    ]);
    const inventoryProducts = products.filter(
      (product) =>
        !isAmmunitionCategory(product.category.name),
    );
    const groupedCounts = await this.prisma.productDetail.groupBy({
      by: ['productId'],
      where: { productId: { in: inventoryProducts.map((product) => product.id) } },
      _count: { id: true },
    });
    const productCategories = new Map(
      inventoryProducts.map((product) => [product.id, product.categoryId]),
    );
    const categoryCounts: Record<number, number> = {};
    for (const group of groupedCounts) {
      const categoryId = productCategories.get(group.productId);
      if (categoryId) {
        categoryCounts[categoryId] =
          (categoryCounts[categoryId] || 0) + group._count.id;
      }
    }

    return {
      products: inventoryProducts,
      warehouses,
      categoryCounts,
    };
  }

  async create(dto: CreateInventoryDto) {
    const tenantId = this.prisma.getCurrentTenantId();
    if (!tenantId) throw new BadRequestException("Tenant không hợp lệ");
    const serialNumbers = (dto.serialNumbers?.length
      ? dto.serialNumbers
      : [dto.serialNumber]
    ).map((serial) => serial.trim());

    if (!serialNumbers.length || serialNumbers.some((serial) => !serial)) {
      throw new BadRequestException("Vui lòng nhập đầy đủ số hiệu");
    }

    if (new Set(serialNumbers).size !== serialNumbers.length) {
      throw new BadRequestException("Các số hiệu không được trùng nhau");
    }

    const [product, warehouse] = await Promise.all([
      this.prisma.product.findUnique({ where: { id: dto.productId }, select: { id: true, tenantId: true } }),
      this.prisma.warehouse.findUnique({ where: { id: dto.warehouseId }, select: { id: true, tenantId: true } }),
    ]);
    if (product?.tenantId !== tenantId) {
      throw new BadRequestException("Loại khí tài không thuộc đơn vị hiện tại");
    }
    if (warehouse?.tenantId !== tenantId) {
      throw new BadRequestException("Kho không thuộc đơn vị hiện tại");
    }

    const existing = await this.prisma.productDetail.findFirst({
      where: {
        productId: dto.productId,
        serialNumber: { in: serialNumbers },
      },
    });

    if (existing) {
      throw new BadRequestException("Số hiệu đã tồn tại vui lòng nhập lại");
    }

    return this.prisma.$transaction(async (tx: any) => {
      const created: any[] = [];
      for (const serialNumber of serialNumbers) {
        const item = await tx.productDetail.create({
          data: {
          tenantId,
          serialNumber,

        status: dto.status || "IN_STOCK",

        accessory: dto.accessory,

        equipment: dto.equipment,

        militaryEquipment: dto.militaryEquipment,

        importOrder: dto.importOrder,
        importOrderSignedDate: parseImportOrderSignedDate(dto.importOrderSignedDate),

        product: {
          connect: {
            id: dto.productId,
          },
        },

        warehouse: {
          connect: {
            id: dto.warehouseId,
          },
        },
          },
        });
        created.push(item);
      }
      await tx.product.update({
        where: { id: dto.productId },
        data: { quantity: { increment: serialNumbers.length } },
      });
      return created;
    });
  }

  async importFromExcel(rows: ImportInventoryItemDto[]) {
    const tenantId = this.prisma.getCurrentTenantId();
    if (!tenantId) throw new BadRequestException('Tenant không hợp lệ');

    const created: any[] = [];
    const failures: Array<{ row: number; message: string }> = [];
    const products = await this.prisma.product.findMany({
      where: { tenantId },
      select: { id: true, name: true, classification: true, origin: true },
    });

    for (const [index, row] of rows.entries()) {
      const serialNumber = row.serialNumber?.trim();
      const productName = row.productName?.trim();
      const warehouseName = row.warehouseName?.trim();
      if (!serialNumber) {
        failures.push({ row: index + 2, message: 'Thiếu số hiệu' });
        continue;
      }

      let productId = row.productId;
      if (!productId && productName) {
        const normalizedInput = normalizeProductLabel(productName);
        const variantMatches = products.filter(
          (product) =>
            normalizeProductLabel(getProductVariantLabel(product)) ===
            normalizedInput,
        );
        const matchingProducts =
          variantMatches.length > 0
            ? variantMatches
            : products.filter(
                (product) =>
                  normalizeProductLabel(product.name) === normalizedInput,
              );
        if (matchingProducts.length === 1) {
          productId = matchingProducts[0].id;
        } else if (matchingProducts.length > 1) {
          failures.push({
            row: index + 2,
            message: `Khí tài "${productName}" có nhiều biến thể; vui lòng chọn đầy đủ tên biến thể trong mẫu nhập kho`,
          });
          continue;
        }
      }
      if (!productId) {
        failures.push({
          row: index + 2,
          message: productName
            ? `Không tìm thấy khí tài "${productName}" trong đơn vị`
            : 'Thiếu tên khí tài',
        });
        continue;
      }

      let warehouseId = row.warehouseId;
      if (!warehouseId && warehouseName) {
        const warehouse = await this.prisma.warehouse.findFirst({
          where: { tenantId, name: { equals: warehouseName, mode: 'insensitive' } },
          select: { id: true },
        });
        warehouseId = warehouse?.id;
      }
      if (!warehouseId) {
        failures.push({
          row: index + 2,
          message: warehouseName
            ? `Không tìm thấy đầu mối "${warehouseName}" trong đơn vị`
            : 'Thiếu đầu mối',
        });
        continue;
      }

      const [product, warehouse] = await Promise.all([
        this.prisma.product.findFirst({
          where: { id: productId, tenantId },
          select: { id: true },
        }),
        this.prisma.warehouse.findFirst({
          where: { id: warehouseId, tenantId },
          select: { id: true },
        }),
      ]);
      if (!product) {
        failures.push({ row: index + 2, message: 'Khí tài không thuộc đơn vị hiện tại' });
        continue;
      }
      if (!warehouse) {
        failures.push({ row: index + 2, message: 'Đầu mối không thuộc đơn vị hiện tại' });
        continue;
      }

      const item = await this.prisma.$transaction(async (transaction) => {
        const createdItem = await transaction.productDetail.create({
          data: {
            tenantId,
            serialNumber,
            accessory: row.accessory?.trim() || undefined,
            equipment: row.equipment?.trim() || undefined,
            militaryEquipment: row.militaryEquipment?.trim() || undefined,
            importOrder: row.importOrder?.trim() || undefined,
            importOrderSignedDate: parseImportOrderSignedDate(row.importOrderSignedDate),
            status: row.status?.trim() || 'IN_STOCK',
            product: { connect: { id: productId } },
            warehouse: { connect: { id: warehouseId } },
          },
        });
        await transaction.product.update({
          where: { id: productId },
          data: { quantity: { increment: 1 } },
        });
        return createdItem;
      });
      created.push(item);
    }

    return { created, failures };
  }

  async update(id: number, dto: UpdateInventoryDto) {
    const existingRecord = await this.prisma.productDetail.findUnique({
      where: { id },
    });

    if (!existingRecord) {
      throw new BadRequestException("Bản ghi không tồn tại");
    }

    const productId = dto.productId ?? existingRecord.productId;
    const serialNumber = dto.serialNumber ?? existingRecord.serialNumber;

    if (productId && serialNumber) {
      const duplicate = await this.prisma.productDetail.findFirst({
        where: {
          productId,
          serialNumber,
          NOT: {
            id,
          },
        },
      });

      if (duplicate) {
        throw new BadRequestException("Số hiệu đã tồn tại vui lòng nhập lại");
      }
    }

    const data: any = {
      serialNumber: dto.serialNumber,
      accessory: dto.accessory,
      equipment: dto.equipment,
      militaryEquipment: dto.militaryEquipment,
      importOrder: dto.importOrder,
      importOrderSignedDate: dto.importOrderSignedDate === undefined
        ? undefined
        : parseImportOrderSignedDate(dto.importOrderSignedDate),
      status: dto.status,
    };

    if (dto.productId !== undefined) {
      data.product = {
        connect: {
          id: dto.productId,
        },
      };
    }

    if (dto.warehouseId !== undefined) {
      data.warehouse = {
        connect: {
          id: dto.warehouseId,
        },
      };
    }

    const updated = await this.prisma.productDetail.update({
      where: { id },
      data,
      include: {
        product: true,
        owner: true,
        warehouse: true,
      },
    });

    if (dto.productId !== undefined && dto.productId !== existingRecord.productId) {
      await this.prisma.product.update({
        where: { id: existingRecord.productId },
        data: { quantity: { decrement: 1 } },
      });
      await this.prisma.product.update({
        where: { id: dto.productId },
        data: { quantity: { increment: 1 } },
      });
    }

    return updated;
  }

  async moveWarehouse(dto: MoveInventoryWarehouseDto) {
    const tenantId = this.prisma.getCurrentTenantId();
    if (!tenantId) throw new BadRequestException('Tenant không hợp lệ');
    if (!dto || typeof dto !== 'object') {
      throw new BadRequestException('Thông tin chuyển đầu mối không hợp lệ');
    }
    if (!Number.isInteger(dto.warehouseId) || dto.warehouseId <= 0) {
      throw new BadRequestException('Đầu mối nhận không hợp lệ');
    }
    if (
      !Array.isArray(dto.productDetailIds) ||
      dto.productDetailIds.length === 0 ||
      dto.productDetailIds.some((id) => !Number.isInteger(id) || id <= 0)
    ) {
      throw new BadRequestException('Vui lòng chọn ít nhất một khí tài hợp lệ');
    }
    if (new Set(dto.productDetailIds).size !== dto.productDetailIds.length) {
      throw new BadRequestException('Danh sách khí tài bị trùng');
    }

    return this.prisma.$transaction(async (tx: any) => {
      const warehouse = await tx.warehouse.findFirst({
        where: { id: dto.warehouseId, tenantId },
        select: { id: true },
      });
      if (!warehouse) throw new BadRequestException('Đầu mối nhận không thuộc đơn vị hiện tại');

      const eligibleItems = await tx.productDetail.findMany({
        where: {
          id: { in: dto.productDetailIds },
          tenantId,
          status: 'IN_STOCK',
        },
        select: { id: true },
      });
      if (eligibleItems.length !== dto.productDetailIds.length) {
        throw new BadRequestException('Một số khí tài không còn trong kho hoặc không thuộc đơn vị hiện tại');
      }

      const result = await tx.productDetail.updateMany({
        where: {
          id: { in: dto.productDetailIds },
          tenantId,
          status: 'IN_STOCK',
        },
        data: { warehouseId: dto.warehouseId },
      });
      if (result.count !== dto.productDetailIds.length) {
        throw new BadRequestException('Không thể chuyển toàn bộ khí tài đã chọn');
      }
      return { movedCount: result.count };
    });
  }

  async remove(id: number) {
    const detail = await this.prisma.productDetail.findUnique({
      where: { id },
      select: { productId: true },
    });
    if (!detail) throw new BadRequestException("Bản ghi không tồn tại");

    return this.prisma.$transaction(async (tx) => {
      await tx.repairRecord.deleteMany({
        where: { productDetailId: id },
      });

      const removed = await tx.productDetail.delete({
        where: { id },
      });

      await tx.product.update({
        where: { id: detail.productId },
        data: { quantity: { decrement: 1 } },
      });

      return removed;
    });
  }
}