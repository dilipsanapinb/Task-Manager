import { Module } from '@nestjs/common';
import { UsersModule } from '../users/users.module';
import { AiModule } from '../ai/ai.module';
import { BriefingService } from './briefing.service';
import { BriefingController } from './briefing.controller';

@Module({
  imports: [UsersModule, AiModule],
  providers: [BriefingService],
  controllers: [BriefingController],
  exports: [BriefingService],
})
export class BriefingModule {}
