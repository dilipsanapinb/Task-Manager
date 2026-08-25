import { Module } from '@nestjs/common';
import { TasksModule } from '../tasks/tasks.module';
import { UsersModule } from '../users/users.module';
import { AiProviderService } from './ai-provider.service';
import { AiService } from './ai.service';
import { AiController } from './ai.controller';

@Module({
  imports: [TasksModule, UsersModule],
  providers: [AiProviderService, AiService],
  controllers: [AiController],
  exports: [AiProviderService],
})
export class AiModule {}
