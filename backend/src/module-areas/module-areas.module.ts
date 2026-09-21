import { Module } from '@nestjs/common';
import { ModuleAreasService } from './module-areas.service';
import { ModuleAreasController } from './module-areas.controller';

@Module({
  providers: [ModuleAreasService],
  controllers: [ModuleAreasController],
})
export class ModuleAreasModule {}
