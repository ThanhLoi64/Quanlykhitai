import { Module } from '@nestjs/common';
import { PrismaModule } from '../prisma/prisma.module';
import { CollectiveRegistrationController } from './collective-registration.controller';
import { CollectiveRegistrationService } from './collective-registration.service';

@Module({
  imports: [PrismaModule],
  controllers: [CollectiveRegistrationController],
  providers: [CollectiveRegistrationService],
})
export class CollectiveRegistrationModule {}
