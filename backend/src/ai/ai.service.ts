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

export interface TaskSpecDraft {
  background: string;
  acceptanceCriteria: string;
  dependencies: string;
  testingNotes: string;
  /** True when the task, even after drafting, is too vague to hand to an intern. */
  tooVagueForIntern: boolean;
  /** One-sentence explanation when tooVagueForIntern is true, else null. */
  vaguenessReason: string | null;
}

export interface SubtaskProposal {
  title: string;
  acceptanceCriteria: string;
}

export interface TaskBreakdown {
  subtasks: SubtaskProposal[];
  /** Short note on sequencing/assumptions, or null. */
  note: string | null;
}

export interface DodCheckResult {
  verdict: 'READY' | 'NOT_READY';
  gaps: string[];
  summary: string;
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
    workspaceId: string,
  ): Promise<AiExtractResult> {
    const users = await this.usersService.findAll(workspaceId);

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
      workspaceId,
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
    workspaceId: string,
  ): Promise<BulkExtractResult> {
    const users = await this.usersService.findAll(workspaceId);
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
        workspaceId,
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
    actingUser: { id: string; role: Role; workspaceId: string },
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
  async findSimilarBugsWithNote(title: string, workspaceId: string, description?: string) {
    const candidates = await this.tasksService.findSimilarBugs(title, workspaceId, description);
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

  /**
   * Drafts the structured task-spec fields (background, acceptance criteria,
   * dependencies, testing notes) from a thin title + optional description, and
   * flags whether the task is still too vague to hand to an intern. This is a
   * drafting aid only — the caller reviews and edits before saving, and the
   * intern-readiness gate still lives in TasksService. Grounded strictly in
   * the input: the model is told to leave a field empty rather than invent
   * detail it can't infer.
   */
  async draftTaskSpec(input: {
    title: string;
    description?: string;
    projectId?: string;
  }): Promise<TaskSpecDraft> {
    let projectName: string | null = null;
    if (input.projectId) {
      const project = await this.prisma.project.findUnique({
        where: { id: input.projectId },
        select: { name: true, description: true },
      });
      projectName = project?.name ?? null;
    }

    const systemPrompt = `You help a team lead turn a rough task idea into a well-specified task before it is assigned, especially to a junior developer or intern. Given a task title and optional description, produce a structured spec.

You MUST respond with ONLY valid JSON matching exactly this schema, no prose, no markdown fences, no extra keys:
{
  "background": string,
  "acceptanceCriteria": string,
  "dependencies": string,
  "testingNotes": string,
  "tooVagueForIntern": boolean,
  "vaguenessReason": string | null
}

Rules:
- "background": one or two sentences of context — why this work matters and where it fits. If the input gives nothing to go on, use an empty string.
- "acceptanceCriteria": a concise markdown checklist ("- [ ] ...") of concrete, verifiable conditions that define done. This is the most important field. Prefer specific, testable statements over vague ones.
- "dependencies": anything this task depends on (other tasks, services, access, decisions) that you can reasonably infer from the input. Empty string if none are implied.
- "testingNotes": how to verify the work (cases to cover, how to reproduce). Empty string if you can't infer any.
- Do NOT invent specifics (file names, endpoints, people) that are not present or clearly implied by the input — leave a field empty rather than fabricate.
- "tooVagueForIntern": true if, even after your drafting, the task is too open-ended or underspecified to hand to an intern without more direction from the lead (e.g. "improve the platform"). false if your acceptance criteria are concrete enough for an intern to execute.
- "vaguenessReason": if tooVagueForIntern is true, one short sentence on what's missing; otherwise null.

Respond with ONLY the JSON object.`;

    const userPrompt = `Title: "${input.title}"${
      input.description ? `\nDescription: ${input.description}` : ''
    }${projectName ? `\nProject: ${projectName}` : ''}
Today: ${new Date().toISOString().slice(0, 10)}`;

    const draft = await this.aiProviderService.completeJson<TaskSpecDraft>(
      systemPrompt,
      userPrompt,
    );

    // Defensive normalization — the model is asked for these exact keys, but
    // never trust an LLM to always comply.
    return {
      background: typeof draft.background === 'string' ? draft.background : '',
      acceptanceCriteria:
        typeof draft.acceptanceCriteria === 'string' ? draft.acceptanceCriteria : '',
      dependencies: typeof draft.dependencies === 'string' ? draft.dependencies : '',
      testingNotes: typeof draft.testingNotes === 'string' ? draft.testingNotes : '',
      tooVagueForIntern: draft.tooVagueForIntern === true,
      vaguenessReason:
        typeof draft.vaguenessReason === 'string' ? draft.vaguenessReason : null,
    };
  }

  /**
   * Breaks a broad requirement into an ordered set of smaller, spec-complete
   * subtasks (the plan's "break large requirements into smaller measurable
   * deliverables"). A proposal only — the caller reviews, edits, and creates
   * the ones they want as subtasks. Each carries acceptance criteria so it
   * satisfies the intern-readiness gate on creation.
   */
  async breakDownTask(input: {
    title: string;
    description?: string;
    projectId?: string;
  }): Promise<TaskBreakdown> {
    let projectName: string | null = null;
    if (input.projectId) {
      const project = await this.prisma.project.findUnique({
        where: { id: input.projectId },
        select: { name: true },
      });
      projectName = project?.name ?? null;
    }

    const systemPrompt = `You help a team lead break a broad requirement into smaller, well-scoped subtasks that can each be handed to one developer. Given the parent requirement, propose an ordered list of subtasks that together deliver it.

You MUST respond with ONLY valid JSON matching exactly this schema, no prose, no markdown fences, no extra keys:
{
  "subtasks": [
    { "title": string, "acceptanceCriteria": string }
  ],
  "note": string | null
}

Rules:
- Order the subtasks in a sensible implementation sequence (earliest first).
- Each "title" is a concise, specific deliverable (e.g. "Add limit/offset params to the vulnerability query layer"), never vague ("improve the module").
- Each "acceptanceCriteria" is a short markdown checklist ("- [ ] ...") of concrete, verifiable conditions for that subtask.
- Propose between 2 and 8 subtasks. If the requirement is already small enough to be a single task, return a single subtask that restates it cleanly.
- "note": one short sentence on sequencing or an assumption you made, or null.
- Do NOT invent specifics (file names, endpoints, people) not present or clearly implied by the input. Keep criteria outcome-focused when details are unknown.

Respond with ONLY the JSON object.`;

    const userPrompt = `Parent requirement: "${input.title}"${
      input.description ? `\nDetails: ${input.description}` : ''
    }${projectName ? `\nProject: ${projectName}` : ''}`;

    const result = await this.aiProviderService.completeJson<TaskBreakdown>(
      systemPrompt,
      userPrompt,
    );

    const subtasks = Array.isArray(result.subtasks)
      ? result.subtasks
          .filter((s) => s && typeof s.title === 'string' && s.title.trim())
          .map((s) => ({
            title: s.title.trim(),
            acceptanceCriteria:
              typeof s.acceptanceCriteria === 'string' ? s.acceptanceCriteria : '',
          }))
      : [];

    return {
      subtasks,
      note: typeof result.note === 'string' ? result.note : null,
    };
  }

  /**
   * Definition-of-Done checker: reads a task's spec (acceptance criteria,
   * testing notes), its DoD checklist state, and whether a PR is linked, then
   * flags what still looks outstanding before it can be called done. Advisory
   * only — it never changes the task, it just tells the reviewer where to
   * look (catches "code written but not really done").
   */
  async checkDefinitionOfDone(taskId: string, workspaceId: string): Promise<DodCheckResult> {
    const task = await this.tasksService.findById(taskId, workspaceId);
    // findById includes checklistItems (TASK_DETAIL_INCLUDE).
    const checklist = (task as unknown as {
      checklistItems?: { label: string; isDone: boolean }[];
    }).checklistItems ?? [];

    const checklistLines = checklist.length
      ? checklist.map((c) => `- [${c.isDone ? 'x' : ' '}] ${c.label}`).join('\n')
      : '(no checklist)';

    const systemPrompt = `You are a Definition-of-Done reviewer for a software task. Given a task's spec and its current state, judge whether it looks genuinely ready to be considered done, and list what still appears outstanding. A task is not done just because code was written — check the acceptance criteria, the Definition-of-Done checklist, testing, documentation, and whether a pull request is linked.

You MUST respond with ONLY valid JSON matching exactly this schema, no prose, no markdown fences, no extra keys:
{
  "verdict": "READY" | "NOT_READY",
  "gaps": [string],
  "summary": string
}

Rules:
- "verdict" is READY only if nothing material appears outstanding; otherwise NOT_READY.
- "gaps" lists specific outstanding items in short phrases (e.g. "3 checklist items unchecked: Code reviewed, QA complete, Deployed", "no pull request linked", "acceptance criterion 'pagination handles empty result' not evidenced"). Empty array if none.
- "summary" is one or two sentences the reviewer can read at a glance.
- Judge strictly from the provided data. Unchecked checklist items and a missing PR link are concrete gaps. Do not invent evidence of completion that isn't shown.

Respond with ONLY the JSON object.`;

    const userPrompt = `Task: "${task.title}" (status ${task.status})
Description: ${task.description || '(none)'}
Acceptance criteria: ${task.acceptanceCriteria || '(none provided)'}
Testing notes: ${task.testingNotes || '(none provided)'}
Pull request linked: ${task.pullRequestUrl ? 'yes' : 'no'}
Definition-of-Done checklist:
${checklistLines}`;

    const result = await this.aiProviderService.completeJson<DodCheckResult>(
      systemPrompt,
      userPrompt,
    );

    return {
      verdict: result.verdict === 'READY' ? 'READY' : 'NOT_READY',
      gaps: Array.isArray(result.gaps)
        ? result.gaps.filter((g): g is string => typeof g === 'string')
        : [],
      summary: typeof result.summary === 'string' ? result.summary : '',
    };
  }
}
