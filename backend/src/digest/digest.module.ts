import { Module } from '@nestjs/common';
import { BriefingModule } from '../briefing/briefing.module';
import { NotificationsModule } from '../notifications/notifications.module';
import { ProjectsModule } from '../projects/projects.module';
import { DigestService } from './digest.service';
import { DigestCronService } from './digest-cron.service';
import { DigestController } from './digest.controller';

@Module({
  imports: [BriefingModule, NotificationsModule, ProjectsModule],
  providers: [DigestService, DigestCronService],
  controllers: [DigestController],
  exports: [DigestService],
})
export class DigestModule {}
