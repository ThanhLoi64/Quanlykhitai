import { ConflictException, Injectable } from "@nestjs/common";
import { PrismaService } from "../prisma/prisma.service";
import { CreateWarehouseDto } from "./dto/create-warehouse.dto";
import { UpdateWarehouseDto } from "./dto/update-warehouse.dto";

@Injectable()
export class WarehouseService {
  constructor(private prisma: PrismaService) {}

  async findAll() {
    const warehouses = await this.prisma.warehouse.findMany({
      orderBy: {
        id: "desc",
      },
    });

    const inventoryCounts = await this.prisma.productDetail.groupBy({
      by: ["warehouseId"],
      where: {
        warehouseId: { not: null },
        status: "IN_STOCK",
      },
      _count: { _all: true },
    });

    const quantityByWarehouse = new Map(
      inventoryCounts
        .filter((item) => item.warehouseId !== null)
        .map((item) => [item.warehouseId as number, item._count._all]),
    );

    return warehouses.map((warehouse) => ({
      ...warehouse,
      quantity: quantityByWarehouse.get(warehouse.id) || 0,
    }));
  }

  create(dto: CreateWarehouseDto) {
    return this.prisma.warehouse.create({ data: dto }).catch((error) => {
      if (error?.code === "P2002") {
        throw new ConflictException("Tên kho đã tồn tại trong đơn vị hiện tại");
      }
      throw error;
    });
  }

  update(id: number, dto: UpdateWarehouseDto) {
    return this.prisma.warehouse.update({ where: { id }, data: dto }).catch((error) => {
      if (error?.code === "P2002") {
        throw new ConflictException("Tên kho đã tồn tại trong đơn vị hiện tại");
      }
      throw error;
    });
  }

  remove(id: number) {
    return this.prisma.warehouse.delete({
      where: { id },
    });
  }
}