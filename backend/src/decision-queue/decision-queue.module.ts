import { Module } from '@nestjs/common';
import { UsersModule } from '../users/users.module';
import { RebalanceModule } from '../rebalance/rebalance.module';
import { ProjectsModule } from '../projects/projects.module';
import { DecisionQueueService } from './decision-queue.service';
import { DecisionQueueController } from './decision-queue.controller';

@Module({
  imports: [UsersModule, RebalanceModule, ProjectsModule],
  providers: [DecisionQueueService],
  controllers: [DecisionQueueController],
})
export class DecisionQueueModule {}
