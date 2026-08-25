import { Injectable, NotFoundException } from '@nestjs/common';
import { ActivitySource, Prisma, Role, Task } from '@prisma/client';
import { PrismaService } from '../prisma/prisma.service';
import { UsersService } from '../users/users.service';
import { TasksService } from '../tasks/tasks.service';
import { AiProviderService } from './ai-provider.service';
import { ConfirmTaskDto } from './dto/confirm-task.dto';

export interface AiExtractResult {
  intent: 'CREATE_TASK' | 'UPDATE_TASK' | 'UNKNOWN';
  title: string;
  assignee: string | null;
  assigneeId: string | null;
  priority: 'LOW' | 'MEDIUM' | 'HIGH' | 'CRITICAL' | null;
  dueDate: string | null;
  projectId: null;
  confidence: number;
  duplicateCandidates: Task[];
  clarificationNeeded: string | null;
  aiInteractionId: string;
}

export type BulkExtractedTask = Omit<AiExtractResult, 'aiInteractionId'>;

export interface BulkExtractResult {
  aiInteractionId: string;
  tasks: BulkExtractedTask[];
}

@Injectable()
export class AiService {
  constructor(
    private prisma: PrismaService,
    private usersService: UsersService,
    private tasksService: TasksService,
    private aiProviderService: AiProviderService,
  ) {}

  async extractAndValidate(
    text: string,
    requestingUserId: string,
  ): Promise<AiExtractResult> {
    const users = await this.usersService.findAll();

    const currentDate = new Date().toISOString().slice(0, 10);
    const rawExtraction = await this.aiProviderService.extractTask(text, {
      users: users.map((u) => ({ id: u.id, name: u.name, email: u.email })),
      currentDate,
    });

    const { assigneeId, clarificationNeeded } = this.resolveAssignee(
      rawExtraction.assignee,
      users,
    );

    const duplicateCandidates = await this.tasksService.findDuplicateCandidates(
      rawExtraction.title,
      assigneeId,
    );

    const interaction = await this.prisma.aiInteraction.create({
      data: {
        userId: requestingUserId,
        inputText: text,
        rawResponse: rawExtraction as unknown as Prisma.InputJsonValue,
        intent: rawExtraction.intent,
        confidence: rawExtraction.confidence,
      },
    });

    return {
      intent: rawExtraction.intent,
      title: rawExtraction.title,
      assignee: rawExtraction.assignee,
      assigneeId,
      priority: rawExtraction.priority,
      dueDate: rawExtraction.due_date,
      projectId: null,
      confidence: rawExtraction.confidence,
      duplicateCandidates,
      clarificationNeeded,
      aiInteractionId: interaction.id,
    };
  }

  /**
   * Scans a long document (e.g. pasted meeting notes) for every distinct
   * action item and returns a reviewable proposal per item. Logs ONE
   * AiInteraction for the whole document (average confidence across items) —
   * unlike the single-task flow, individual items are not tracked back to a
   * resultTaskId since a batch can produce many tasks.
   */
  async extractBulkAndValidate(
    text: string,
    requestingUserId: string,
  ): Promise<BulkExtractResult> {
    const users = await this.usersService.findAll();
    const currentDate = new Date().toISOString().slice(0, 10);

    const rawExtractions = await this.aiProviderService.extractTasksBulk(text, {
      users: users.map((u) => ({ id: u.id, name: u.name, email: u.email })),
      currentDate,
    });

    const tasks: BulkExtractedTask[] = [];
    for (const rawExtraction of rawExtractions) {
      const { assigneeId, clarificationNeeded } = this.resolveAssignee(
        rawExtraction.assignee,
        users,
      );
      const duplicateCandidates = await this.tasksService.findDuplicateCandidates(
        rawExtraction.title,
        assigneeId,
      );
      tasks.push({
        intent: rawExtraction.intent,
        title: rawExtraction.title,
        assignee: rawExtraction.assignee,
        assigneeId,
        priority: rawExtraction.priority,
        dueDate: rawExtraction.due_date,
        projectId: null,
        confidence: rawExtraction.confidence,
        duplicateCandidates,
        clarificationNeeded,
      });
    }

    const averageConfidence = tasks.length
      ? tasks.reduce((sum, t) => sum + t.confidence, 0) / tasks.length
      : 0;

    const interaction = await this.prisma.aiInteraction.create({
      data: {
        userId: requestingUserId,
        inputText: text,
        rawResponse: rawExtractions as unknown as Prisma.InputJsonValue,
        intent: 'BULK_EXTRACT',
        confidence: averageConfidence,
      },
    });

    return { aiInteractionId: interaction.id, tasks };
  }

  async confirmAndCreate(
    dto: ConfirmTaskDto,
    actingUser: { id: string; role: Role },
  ): Promise<Task> {
    const userId = actingUser.id;
    let aiConfidence: number | undefined;

    if (dto.aiInteractionId) {
      const interaction = await this.prisma.aiInteraction.findUnique({
        where: { id: dto.aiInteractionId },
      });
      if (!interaction) {
        throw new NotFoundException('AI interaction not found');
      }
      aiConfidence = interaction.confidence ?? undefined;
    }

    const task = await this.tasksService.create(
      {
        title: dto.title,
        description: dto.description,
        projectId: dto.projectId,
        // AI extraction still resolves one name per task — wrap it into the
        // multi-assignee array the task model now expects.
        assigneeIds: dto.assigneeId ? [dto.assigneeId] : undefined,
        // AI extraction doesn't infer a manager — default to whoever is
        // confirming the task, same as a person quick-creating a task
        // naturally starts out managing their own work.
        managerId: dto.managerId ?? userId,
        priority: dto.priority,
        dueDate: dto.dueDate,
      },
      actingUser,
      { source: ActivitySource.AI, aiConfidence },
    );

    if (dto.aiInteractionId) {
      await this.prisma.aiInteraction.update({
        where: { id: dto.aiInteractionId },
        data: { resultTaskId: task.id },
      });
    }

    return task;
  }

  /**
   * Resolve a raw assignee name mentioned by the LLM to an actual user id.
   * - null mentioned name -> no assignee, no clarification needed.
   * - exactly one case-insensitive exact-name match -> resolved.
   * - no exact match: fall back to a case-insensitive "contains" match
   *   (either direction). Exactly one candidate -> resolved.
   * - zero or multiple candidates at either stage -> clarification needed.
   */
  private resolveAssignee(
    assignee: string | null,
    users: { id: string; name: string; email: string }[],
  ): { assigneeId: string | null; clarificationNeeded: string | null } {
    if (!assignee) {
      return { assigneeId: null, clarificationNeeded: null };
    }

    const needle = assignee.trim().toLowerCase();

    const exactMatches = users.filter(
      (u) => u.name.trim().toLowerCase() === needle,
    );
    if (exactMatches.length === 1) {
      return { assigneeId: exactMatches[0].id, clarificationNeeded: null };
    }
    if (exactMatches.length > 1) {
      return {
        assigneeId: null,
        clarificationNeeded: `Multiple team members match "${assignee}": ${exactMatches
          .map((u) => u.name)
          .join(', ')} — please pick one`,
      };
    }

    const partialMatches = users.filter((u) => {
      const name = u.name.trim().toLowerCase();
      return name.includes(needle) || needle.includes(name);
    });

    if (partialMatches.length === 1) {
      return { assigneeId: partialMatches[0].id, clarificationNeeded: null };
    }
    if (partialMatches.length > 1) {
      return {
        assigneeId: null,
        clarificationNeeded: `Multiple team members match "${assignee}": ${partialMatches
          .map((u) => u.name)
          .join(', ')} — please pick one`,
      };
    }

    return {
      assigneeId: null,
      clarificationNeeded: `No team member found matching "${assignee}"`,
    };
  }

  /**
   * "Have we seen a bug like this before" — deterministic candidates first
   * (TasksService.findSimilarBugs), AI only writes a short explanation on
   * top of real matches, never invents one. No AI call at all when there
   * are zero candidates (mirrors RebalanceService's short-circuit pattern).
   */
  async findSimilarBugsWithNote(title: string, description?: string) {
    const candidates = await this.tasksService.findSimilarBugs(title, description);
    if (candidates.length === 0) {
      return { candidates, note: null };
    }

    const systemPrompt = `You are helping a developer triage a new bug report by pointing out how it relates to past bug tasks that were found by keyword search. You are given the new bug's title and a list of past bug tasks (title, status, severity). Write at most two sentences: why these look related, and/or what to check first given what was already found before. Be concise and strictly factual — only reference what's given, never invent a cause, a fix, or a detail not present in the input.`;
    const userPrompt = `New bug: "${title}"${description ? `\nDescription: ${description}` : ''}

Past bug tasks found by keyword search:
${candidates
  .map((c) => `- "${c.title}" (status ${c.status}${c.severity ? `, ${c.severity}` : ''})`)
  .join('\n')}`;

    const note = await this.aiProviderService.complete(systemPrompt, userPrompt);
    return { candidates, note };
  }
}
