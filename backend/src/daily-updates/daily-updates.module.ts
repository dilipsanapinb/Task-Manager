import { Module } from '@nestjs/common';
import { UsersModule } from '../users/users.module';
import { AiModule } from '../ai/ai.module';
import { DailyUpdatesService } from './daily-updates.service';
import { DailyUpdatesController } from './daily-updates.controller';

@Module({
  imports: [UsersModule, AiModule],
  providers: [DailyUpdatesService],
  controllers: [DailyUpdatesController],
})
export class DailyUpdatesModule {}
