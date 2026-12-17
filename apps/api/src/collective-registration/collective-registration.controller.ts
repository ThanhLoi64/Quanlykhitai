import {
  Body,
  Controller,
  DefaultValuePipe,
  Delete,
  Get,
  Param,
  ParseIntPipe,
  Patch,
  Post,
  Query,
  Req,
  UseGuards,
} from '@nestjs/common';
import { ApiBearerAuth, ApiTags } from '@nestjs/swagger';
import { JwtAuthGuard } from '../common/guards/jwt-auth.guard';
import { RolesGuard } from '../common/guards/roles.guard';
import { LogService } from '../log/log.service';
import { CreateCollectiveRegistrationDto } from './dto/create-collective-registration.dto';
import { CollectiveRegistrationService } from './collective-registration.service';

@ApiBearerAuth()
@ApiTags('Collective Registrations')
@UseGuards(JwtAuthGuard, RolesGuard)
@Controller('collective-registrations')
export class CollectiveRegistrationController {
  constructor(
    private readonly service: CollectiveRegistrationService,
    private readonly logService: LogService,
  ) {}

  @Get()
  findAll(
    @Req() req: any,
    @Query('page', new DefaultValuePipe(1), ParseIntPipe) page: number,
    @Query('limit', new DefaultValuePipe(1), ParseIntPipe) limit: number,
    @Query('tenantId') tenantId?: string,
  ) {
    return this.service.findAll(
      page,
      limit,
      req.user,
      tenantId === undefined ? undefined : Number(tenantId),
    );
  }

  @Get('options')
  findFormOptions() {
    return this.service.findFormOptions();
  }

  @Post()
  async create(
    @Req() req: any,
    @Body() dto: CreateCollectiveRegistrationDto,
  ) {
    const created = await this.service.create(dto);
    await this.logService.create(
      req.user,
      'Thêm đăng ký biên chế tập thể',
      `Đơn vị: ${dto.department}`,
    );
    return created;
  }

  @Patch(':id')
  async update(
    @Req() req: any,
    @Param('id', ParseIntPipe) id: number,
    @Body() dto: Partial<CreateCollectiveRegistrationDto>,
  ) {
    const updated = await this.service.update(id, dto);
    await this.logService.create(
      req.user,
      'Cập nhật đăng ký biên chế tập thể',
      `ID đăng ký: ${id}`,
    );
    return updated;
  }

  @Delete(':id')
  async remove(@Req() req: any, @Param('id', ParseIntPipe) id: number) {
    const removed = await this.service.remove(id);
    await this.logService.create(
      req.user,
      'Xóa đăng ký biên chế tập thể',
      `ID đăng ký: ${id}`,
    );
    return removed;
  }
}
