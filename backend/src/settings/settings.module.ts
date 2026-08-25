import { Module } from '@nestjs/common';
import { AiModule } from '../ai/ai.module';
import { SettingsService } from './settings.service';
import { SettingsController } from './settings.controller';

@Module({
  imports: [AiModule],
  providers: [SettingsService],
  controllers: [SettingsController],
})
export class SettingsModule {}
