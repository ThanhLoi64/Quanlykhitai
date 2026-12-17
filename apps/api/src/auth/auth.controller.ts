import {
  BadRequestException,
  Body,
  Controller,
  Post,
  Get,
  Patch,
  Req,
  UploadedFile,
  UseGuards,
  UseInterceptors,
} from '@nestjs/common';
import { FileInterceptor } from '@nestjs/platform-express';
import { AuthService } from './auth.service';
import { LoginDto } from './dto/login.dto';
import { ApiBearerAuth, ApiTags } from '@nestjs/swagger';
import { JwtAuthGuard } from '../common/guards/jwt-auth.guard';
import { CreateChildAccountDto } from './dto/create-child-account.dto';
import { RolesGuard } from '../common/guards/roles.guard';
import { Roles } from '../common/decorators/roles.decorator';

@ApiTags("Auth")
@ApiBearerAuth()
@Controller('auth')
export class AuthController {

  constructor(
    private readonly authService: AuthService
  ) {}


  @Post('login')
  login(
    @Body() dto: LoginDto
  ) {
    return this.authService.login(
      dto.username,
      dto.password
    );

  }

  @Post('change-password')
  @UseGuards(JwtAuthGuard)
  changePassword(
    @Req() req: any,
    @Body() body: { currentPassword?: unknown; newPassword?: unknown },
  ) {
    return this.authService.changePassword(
      req.user.id,
      body.currentPassword,
      body.newPassword,
    );
  }

  @Get('profile')
  @UseGuards(JwtAuthGuard)
  getProfile(@Req() req: any) {
    return this.authService.getProfile(req.user.id);
  }

  @Patch('profile')
  @UseGuards(JwtAuthGuard)
  @UseInterceptors(
    FileInterceptor('avatar', {
      limits: { fileSize: 5 * 1024 * 1024 },
      fileFilter: (_request, file, callback) => {
        if (!['image/jpeg', 'image/png', 'image/webp', 'image/avif'].includes(file.mimetype)) {
          callback(new BadRequestException('Ảnh đại diện phải là JPG, PNG, WebP hoặc AVIF'), false);
          return;
        }
        callback(null, true);
      },
    }),
  )
  updateProfile(
    @Req() req: any,
    @Body() body: { fullName?: string; removeAvatar?: string },
    @UploadedFile() avatar?: any,
  ) {
    return this.authService.updateProfile(req.user.id, body, avatar);
  }

  @Get('child-weapon-summary')
  @UseGuards(JwtAuthGuard)
  childWeaponSummary(@Req() req: any) {
    return this.authService.getChildWeaponSummary(req.user);
  }

  @Patch('child-weapon-summary/order')
  @UseGuards(JwtAuthGuard, RolesGuard)
  @Roles('SYSADMIN')
  reorderChildWeaponSummary(@Req() req: any, @Body() body: { tenantIds: number[] }) {
    return this.authService.reorderChildTenants(req.user, body?.tenantIds);
  }

  @Get('child-accounts')
  @UseGuards(JwtAuthGuard)
  childAccounts(@Req() req: any) {
    return this.authService.getChildAccounts(req.user);
  }

  @Post('child-accounts')
  @UseGuards(JwtAuthGuard, RolesGuard)
  @Roles('SYSADMIN')
  createChildAccount(@Req() req: any, @Body() dto: CreateChildAccountDto) {
    return this.authService.createChildAccount(req.user, dto);
  }

}