import { Body, Controller, Post, UseGuards } from '@nestjs/common';
import { Role } from '@prisma/client';
import { JwtAuthGuard } from '../common/guards/jwt-auth.guard';
import { RolesGuard } from '../common/guards/roles.guard';
import { Roles } from '../common/decorators/roles.decorator';
import {
  CurrentUser,
  type AuthUser,
} from '../common/decorators/current-user.decorator';
import { NlQueryService } from './nl-query.service';
import { AskQuestionDto } from './dto/ask-question.dto';

@Controller('nl-query')
@UseGuards(JwtAuthGuard, RolesGuard)
@Roles(Role.ADMIN)
export class NlQueryController {
  constructor(private nlQueryService: NlQueryService) {}

  @Post()
  ask(@Body() dto: AskQuestionDto, @CurrentUser() user: AuthUser) {
    return this.nlQueryService.ask(dto.question, { id: user.id, role: user.role as Role, workspaceId: user.workspaceId });
  }
}
