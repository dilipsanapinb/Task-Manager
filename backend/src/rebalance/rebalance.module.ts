import { Module } from '@nestjs/common';
import { AiModule } from '../ai/ai.module';
import { DashboardModule } from '../dashboard/dashboard.module';
import { RebalanceService } from './rebalance.service';
import { RebalanceController } from './rebalance.controller';

@Module({
  imports: [AiModule, DashboardModule],
  providers: [RebalanceService],
  controllers: [RebalanceController],
  exports: [RebalanceService],
})
export class RebalanceModule {}
