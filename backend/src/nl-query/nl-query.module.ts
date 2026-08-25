import { Module } from '@nestjs/common';
import { UsersModule } from '../users/users.module';
import { AiModule } from '../ai/ai.module';
import { DashboardModule } from '../dashboard/dashboard.module';
import { AnalyticsModule } from '../analytics/analytics.module';
import { ProjectsModule } from '../projects/projects.module';
import { NlQueryService } from './nl-query.service';
import { NlQueryController } from './nl-query.controller';

@Module({
  imports: [UsersModule, AiModule, DashboardModule, AnalyticsModule, ProjectsModule],
  providers: [NlQueryService],
  controllers: [NlQueryController],
})
export class NlQueryModule {}
