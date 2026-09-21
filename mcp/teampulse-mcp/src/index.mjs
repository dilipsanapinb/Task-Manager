#!/usr/bin/env node
/**
 * TeamPulse MCP server.
 *
 * Bridges Kiro to the TeamPulse Task Manager so an in-progress task assigned
 * to the Kiro bot account can be pulled into the IDE, implemented, and handed
 * back to a human reviewer.
 *
 * Config (env):
 *   TEAMPULSE_API_URL   Backend base URL incl. /api, e.g. http://192.168.1.37:5001/api
 *   TEAMPULSE_EMAIL     Bot account email (the "Kiro" user tasks get assigned to)
 *   TEAMPULSE_PASSWORD  Bot account password
 *   TEAMPULSE_PROJECT_ID  Optional. When set (project-scoped install), scopes
 *                         list_assigned_tasks to this project by default, so a
 *                         bot connected to multiple product repos never pulls
 *                         another project's work into the wrong one.
 */

import { McpServer } from '@modelcontextprotocol/sdk/server/mcp.js';
import { StdioServerTransport } from '@modelcontextprotocol/sdk/server/stdio.js';
import { z } from 'zod';
import { TeamPulseClient, TeamPulseApiError } from './api.mjs';

const TASK_STATUSES = [
  'BACKLOG',
  'TODO',
  'RESEARCH',
  'IN_PROGRESS',
  'BLOCKED',
  'REVIEW',
  'TESTING',
  'DONE',
];

const client = new TeamPulseClient({
  baseUrl: process.env.TEAMPULSE_API_URL,
  email: process.env.TEAMPULSE_EMAIL,
  password: process.env.TEAMPULSE_PASSWORD,
});

const DEFAULT_PROJECT_ID = process.env.TEAMPULSE_PROJECT_ID || undefined;

// --- Formatting helpers -----------------------------------------------------

function assigneeNames(task) {
  return (task.assignees ?? []).map((a) => a.user?.name ?? a.userId).filter(Boolean);
}

function summarizeTask(task) {
  return {
    id: task.id,
    ref: `#${task.sequenceNumber}`,
    title: task.title,
    status: task.status,
    priority: task.priority,
    type: task.type,
    severity: task.severity ?? undefined,
    project: task.project?.name ?? undefined,
    assignees: assigneeNames(task),
    dueDate: task.dueDate ?? undefined,
    blocked: task.status === 'BLOCKED' ? task.blockedReason ?? true : undefined,
    updatedAt: task.updatedAt,
  };
}

function detailTask(task) {
  return {
    id: task.id,
    ref: `#${task.sequenceNumber}`,
    title: task.title,
    status: task.status,
    priority: task.priority,
    type: task.type,
    severity: task.severity ?? undefined,
    description: task.description ?? '',
    project: task.project ? { id: task.project.id, name: task.project.name } : undefined,
    assignees: assigneeNames(task),
    manager: task.manager?.name ?? undefined,
    creator: task.creator?.name ?? undefined,
    parentTask: task.parentTask ? { id: task.parentTask.id, title: task.parentTask.title } : undefined,
    subtaskCount: task._count?.subtasks ?? (task.subtasks?.length ?? 0),
    startDate: task.startDate ?? undefined,
    dueDate: task.dueDate ?? undefined,
    estimatedEffort: task.estimatedEffort ?? undefined,
    blockedReason: task.blockedReason ?? undefined,
    tags: (task.tags ?? []).map((t) => t.name),
    comments: (task.comments ?? []).map((c) => ({
      author: c.user?.name ?? c.userId,
      content: c.content,
      createdAt: c.createdAt,
    })),
    createdAt: task.createdAt,
    updatedAt: task.updatedAt,
  };
}

/** Wrap a handler so API errors surface as readable tool errors, not crashes. */
function safe(handler) {
  return async (args) => {
    try {
      return await handler(args ?? {});
    } catch (err) {
      const detail =
        err instanceof TeamPulseApiError
          ? `TeamPulse API error${err.status ? ` (${err.status})` : ''}: ${err.message}`
          : `Error: ${err?.message ?? String(err)}`;
      return { isError: true, content: [{ type: 'text', text: detail }] };
    }
  };
}

function json(data) {
  return { content: [{ type: 'text', text: JSON.stringify(data, null, 2) }] };
}

// --- Server + tools ---------------------------------------------------------

const server = new McpServer({ name: 'teampulse', version: '1.0.0' });

server.registerTool(
  'whoami',
  {
    title: 'Who am I',
    description:
      'Return the TeamPulse bot account Kiro is authenticated as. Use this to confirm the connection works and to learn the bot user id that tasks get assigned to.',
    inputSchema: {},
  },
  safe(async () => {
    const user = await client.ensureAuth();
    return json({
      id: user.id,
      name: user.name,
      email: user.email,
      role: user.role,
      apiUrl: client.baseUrl,
    });
  }),
);

server.registerTool(
  'list_assigned_tasks',
  {
    title: 'List tasks assigned to Kiro',
    description:
      'List tasks assigned to the Kiro bot account. Defaults to IN_PROGRESS tasks — the queue of work a developer has handed to Kiro. This is the primary entry point: call it first to see what to work on.',
    inputSchema: {
      status: z
        .enum(TASK_STATUSES)
        .optional()
        .describe('Filter by status. Defaults to IN_PROGRESS. Pass no status only when you truly want every status.'),
      allStatuses: z
        .boolean()
        .optional()
        .describe('When true, return assigned tasks in every status (ignores the status filter).'),
      projectId: z
        .string()
        .optional()
        .describe(
          "Restrict to a single project id. Defaults to TEAMPULSE_PROJECT_ID when the server is configured for one project; pass explicitly to override, or pass an empty string to see every project's tasks for this bot.",
        ),
    },
  },
  safe(async ({ status, allStatuses, projectId }) => {
    const me = await client.ensureAuth();
    const query = { assigneeId: me.id };
    if (!allStatuses) query.status = status ?? 'IN_PROGRESS';
    const effectiveProjectId = projectId === undefined ? DEFAULT_PROJECT_ID : projectId || undefined;
    if (effectiveProjectId) query.projectId = effectiveProjectId;
    const tasks = await client.listTasks(query);
    return json({
      assignedTo: me.name,
      statusFilter: allStatuses ? 'ALL' : query.status,
      projectFilter: effectiveProjectId ?? 'ALL',
      count: tasks.length,
      tasks: tasks.map(summarizeTask),
    });
  }),
);

server.registerTool(
  'list_tasks',
  {
    title: 'List tasks (filtered)',
    description:
      'List tasks across the board with optional filters. Useful for finding related work, siblings of a task, or tasks by project/assignee/status.',
    inputSchema: {
      assigneeId: z.string().optional(),
      projectId: z.string().optional(),
      teamId: z.string().optional(),
      status: z.enum(TASK_STATUSES).optional(),
      priority: z.enum(['LOW', 'MEDIUM', 'HIGH', 'CRITICAL']).optional(),
      type: z.enum(['TASK', 'FEATURE', 'BUG', 'CHANGE']).optional(),
    },
  },
  safe(async (filters) => {
    const tasks = await client.listTasks(filters);
    return json({ count: tasks.length, tasks: tasks.map(summarizeTask) });
  }),
);

server.registerTool(
  'get_task',
  {
    title: 'Get full task details',
    description:
      'Fetch the complete details of a task by id: description, comments, tags, assignees, project, parent/subtasks, dates. Call this before starting implementation so you have the full spec and discussion.',
    inputSchema: {
      taskId: z.string().describe('The task id (not the #sequenceNumber).'),
    },
  },
  safe(async ({ taskId }) => {
    const task = await client.getTask(taskId);
    return json(detailTask(task));
  }),
);

server.registerTool(
  'get_task_activities',
  {
    title: 'Get task activity log',
    description:
      'Fetch the chronological activity log for a task (status changes, field edits, notes). Useful for understanding history and why a task is where it is.',
    inputSchema: {
      taskId: z.string(),
    },
  },
  safe(async ({ taskId }) => {
    const activities = await client.listActivities(taskId);
    return json({
      count: activities.length,
      activities: activities.map((a) => ({
        action: a.action,
        field: a.field ?? undefined,
        from: a.oldValue ?? undefined,
        to: a.newValue ?? undefined,
        note: a.note ?? undefined,
        by: a.user?.name ?? 'System',
        source: a.source,
        at: a.createdAt,
      })),
    });
  }),
);

server.registerTool(
  'add_task_comment',
  {
    title: 'Add a comment to a task',
    description:
      'Post a comment on a task. Use this to log progress, decisions, assumptions, or questions so the human reviewer has context. Supports @mentions and markdown.',
    inputSchema: {
      taskId: z.string(),
      content: z.string().min(1).describe('The comment body (markdown allowed).'),
    },
  },
  safe(async ({ taskId, content }) => {
    const comment = await client.addComment(taskId, content);
    return json({ ok: true, commentId: comment?.id, createdAt: comment?.createdAt });
  }),
);

server.registerTool(
  'update_task_status',
  {
    title: 'Update task status',
    description:
      'Move a task to a new status. When moving to BLOCKED provide a reason (stored as the blocker reason); for any other transition the reason is recorded as a status-change note. Use RESEARCH when the task still needs investigation or design work before implementation can start, and REVIEW to hand a finished implementation back to a human.',
    inputSchema: {
      taskId: z.string(),
      status: z.enum(TASK_STATUSES),
      reason: z
        .string()
        .optional()
        .describe('Why the status changed. Required when moving to BLOCKED.'),
    },
  },
  safe(async ({ taskId, status, reason }) => {
    if (status === 'BLOCKED' && !reason) {
      return { isError: true, content: [{ type: 'text', text: 'A reason is required when moving a task to BLOCKED.' }] };
    }
    const patch = { status };
    if (reason) {
      if (status === 'BLOCKED') patch.blockedReason = reason;
      else patch.statusChangeReason = reason;
    }
    const task = await client.updateTask(taskId, patch);
    return json({ ok: true, task: summarizeTask(task) });
  }),
);

server.registerTool(
  'submit_for_review',
  {
    title: 'Submit implementation for review',
    description:
      'Finish a task: post a summary comment describing what was implemented and how it was verified, then move the task to REVIEW so a developer can review Kiro\'s work. This is the standard hand-off at the end of orchestrator work.',
    inputSchema: {
      taskId: z.string(),
      summary: z
        .string()
        .min(1)
        .describe('Markdown summary of what changed, files touched, how it was tested, and anything the reviewer should check.'),
    },
  },
  safe(async ({ taskId, summary }) => {
    await client.addComment(taskId, `**Kiro implementation summary**\n\n${summary}`);
    const task = await client.updateTask(taskId, {
      status: 'REVIEW',
      statusChangeReason: 'Implemented by Kiro — ready for developer review.',
    });
    return json({ ok: true, task: summarizeTask(task) });
  }),
);

// --- Boot -------------------------------------------------------------------

async function main() {
  const transport = new StdioServerTransport();
  await server.connect(transport);
  // stderr only — stdout is reserved for the MCP protocol stream.
  console.error(`[teampulse-mcp] connected. API=${client.baseUrl}`);
}

main().catch((err) => {
  console.error('[teampulse-mcp] fatal:', err);
  process.exit(1);
});
