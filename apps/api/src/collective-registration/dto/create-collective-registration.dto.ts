import { ApiProperty } from '@nestjs/swagger';

export class CreateCollectiveRegistrationDto {
  @ApiProperty({ example: 'Đại đội 1' })
  department!: string;

  @ApiProperty({
    example: [{ ownerId: 2, assignedSection: 'Trung đội 2' }],
    type: 'array',
  })
  members!: { ownerId: number; assignedSection: string }[];

  @ApiProperty({ example: 10 })
  detailId!: number;

  accessory?: string;
  equipment?: string;
  militaryEquipment?: string;
}
