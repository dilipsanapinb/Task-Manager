import { Module } from '@nestjs/common';
import { CustomRolesService } from './custom-roles.service';
import { CustomRolesController } from './custom-roles.controller';

@Module({
  providers: [CustomRolesService],
  controllers: [CustomRolesController],
  exports: [CustomRolesService],
})
export class CustomRolesModule {}
