import { ApiProperty, ApiPropertyOptional } from '@nestjs/swagger';

export class CreateTransferDto {
  @ApiPropertyOptional({ example: 12 })
  productDetailId?: number;

  @ApiPropertyOptional({ example: 3 })
  ammunitionId?: number;

  @ApiPropertyOptional({ example: 100 })
  quantity?: number;

  @ApiPropertyOptional({ example: 5 })
  toWarehouseId?: number;

  @ApiProperty({ example: 20 })
  toUserId!: number;

  @ApiPropertyOptional({ example: 2 })
  approvalUserId?: number;
}

export class CreateTransferBatchDto {
  @ApiProperty({ type: [Object] })
  items!: Array<{
    productDetailId?: number;
    ammunitionId?: number;
    quantity?: number;
  }>;

  @ApiPropertyOptional({ example: 5 })
  toWarehouseId?: number;

  @ApiProperty({ example: 20 })
  toUserId!: number;

  @ApiPropertyOptional({ example: 2 })
  approvalUserId?: number;
}

export class MoveInventoryWarehouseDto {
  productDetailIds!: number[];
  warehouseId!: number;
}