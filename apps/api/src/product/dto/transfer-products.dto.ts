import { ApiProperty } from '@nestjs/swagger';

export class TransferProductsDto {
  @ApiProperty({ type: [Number], example: [1, 2, 3] })
  productIds!: number[];

  @ApiProperty({ example: 20 })
  toUserId?: number;

  @ApiProperty({ example: false, required: false })
  transferToAll?: boolean;
}
