import { Module } from '@nestjs/common';
import { ConfigModule } from '@nestjs/config';
import { ScheduleModule } from '@nestjs/schedule';
import { PrismaModule } from './prisma/prisma.module';
import { AuthModule } from './auth/auth.module';
import { UsersModule } from './users/users.module';
import { TeamsModule } from './teams/teams.module';
import { ProjectsModule } from './projects/projects.module';
import { TasksModule } from './tasks/tasks.module';
import { AiModule } from './ai/ai.module';
import { DashboardModule } from './dashboard/dashboard.module';
import { DailyUpdatesModule } from './daily-updates/daily-updates.module';
import { NotificationsModule } from './notifications/notifications.module';
import { BriefingModule } from './briefing/briefing.module';
import { AnalyticsModule } from './analytics/analytics.module';
import { NlQueryModule } from './nl-query/nl-query.module';
import { RebalanceModule } from './rebalance/rebalance.module';
import { SettingsModule } from './settings/settings.module';
import { DigestModule } from './digest/digest.module';
import { DecisionQueueModule } from './decision-queue/decision-queue.module';
import { UploadsModule } from './uploads/uploads.module';
import { CustomRolesModule } from './custom-roles/custom-roles.module';
import { OnboardingModule } from './onboarding/onboarding.module';
import { ModuleAreasModule } from './module-areas/module-areas.module';
import { WorkspacesModule } from './workspaces/workspaces.module';

@Module({
  imports: [
    ConfigModule.forRoot({ isGlobal: true }),
    ScheduleModule.forRoot(),
    PrismaModule,
    AuthModule,
    UsersModule,
    TeamsModule,
    ProjectsModule,
    TasksModule,
    AiModule,
    DashboardModule,
    DailyUpdatesModule,
    NotificationsModule,
    BriefingModule,
    AnalyticsModule,
    NlQueryModule,
    RebalanceModule,
    SettingsModule,
    DigestModule,
    DecisionQueueModule,
    UploadsModule,
    CustomRolesModule,
    OnboardingModule,
    ModuleAreasModule,
    WorkspacesModule,
  ],
})
export class AppModule {}
