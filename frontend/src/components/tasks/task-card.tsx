'use client';

import { Task, TaskStatus } from '@/lib/types';
import { DUE_STYLES, PRIORITY_STYLES, STATUS_LABELS, STATUS_ORDER, TYPE_LABELS, TYPE_STYLES, delegationState, dueTone } from '@/lib/task-ui';
import { Avatar } from '@/components/teams/avatar';
import { format, parseISO } from 'date-fns';
import { CheckCircle2, Sparkles, Users } from 'lucide-react';
import clsx from 'clsx';

interface TaskCardProps {
  task: Task;
  onClick?: () => void;
  onStatusChange?: (status: TaskStatus) => void;
}

export function TaskCard({ task, onClick, onStatusChange }: TaskCardProps) {
  const due = task.dueDate ? parseISO(task.dueDate) : null;
  const start = task.startDate ? parseISO(task.startDate) : null;
  // A task sitting with a manager who hasn't passed it on is the state worth
  // surfacing — it looks handled from the outside while nobody is on it.
  const delegation = delegationState(task);
  const managerFirstName = task.manager?.name.split(' ')[0] ?? 'manager';

  return (
    <div className="min-w-0 shrink-0 rounded-lg border border-slate-200 bg-white p-3 shadow-sm">
      <button
        type="button"
        onClick={onClick}
        disabled={!onClick}
        className={clsx('block w-full text-left', onClick && 'cursor-pointer')}
      >
        <div className="flex items-start justify-between gap-2">
          <p className="min-w-0 flex-1 break-words text-sm font-medium text-slate-900 [overflow-wrap:anywhere]">
            <span className="mr-1 text-slate-400">#{task.sequenceNumber}</span>
            {task.title}
          </p>
          {(task.aiGenerated ||
            (task.isChangeRequest && task.approvalStatus === 'APPROVED')) && (
            <span className="flex shrink-0 items-center gap-1">
              {task.aiGenerated && (
                <span className="flex items-center gap-0.5 rounded-full bg-violet-100 px-1.5 py-0.5 text-[10px] font-medium text-violet-700">
                  <Sparkles className="h-3 w-3" />
                  AI
                </span>
              )}
              {task.isChangeRequest && task.approvalStatus === 'APPROVED' && (
                <span className="flex items-center gap-0.5 rounded-full bg-green-100 px-1.5 py-0.5 text-[10px] font-medium text-green-700">
                  <CheckCircle2 className="h-3 w-3" />
                  Approved
                </span>
              )}
            </span>
          )}
        </div>

        {task.project && <p className="mt-1 truncate text-xs text-slate-500">{task.project.name}</p>}

        {task.team && (
          <p className="mt-1 flex min-w-0 items-center gap-1 text-xs font-medium text-blue-600">
            <Users className="h-3 w-3 shrink-0" />
            <span className="truncate">{task.team.name}</span>
          </p>
        )}

        {task.parentTask && (
          <p className="mt-1 truncate text-xs text-slate-400">
            &#8618; Subtask of {task.parentTask.title}
          </p>
        )}

        {task.status === 'BLOCKED' && task.blockedReason && (
          <p className="mt-1.5 break-words rounded bg-red-50 px-2 py-1 text-xs text-red-700 [overflow-wrap:anywhere]">
            Blocked: {task.blockedReason}
          </p>
        )}

        {task.tags && task.tags.length > 0 && (
          <div className="mt-2 flex flex-wrap gap-1">
            {task.tags.map((tag) => (
              <span
                key={tag.id}
                className="max-w-full truncate rounded-full bg-slate-100 px-2 py-0.5 text-[11px] text-slate-600"
              >
                {tag.name}
              </span>
            ))}
          </div>
        )}

        <div className="mt-2 flex flex-wrap items-center gap-2">
          <span
            className={clsx(
              'rounded-full px-2 py-0.5 text-[11px] font-medium',
              TYPE_STYLES[task.type],
            )}
          >
            {TYPE_LABELS[task.type]}
          </span>
          <span
            className={clsx(
              'rounded-full px-2 py-0.5 text-[11px] font-medium',
              PRIORITY_STYLES[task.priority],
            )}
          >
            {task.priority}
          </span>
          {!!task._count?.subtasks && (
            <span className="rounded-full bg-slate-100 px-2 py-0.5 text-[11px] font-medium text-slate-600">
              {task._count.subtasks} subtask{task._count.subtasks === 1 ? '' : 's'}
            </span>
          )}
          {start && (
            <span className="text-[11px] text-slate-500">{format(start, 'MMM d')}</span>
          )}
          {start && due && <span className="text-[11px] text-slate-400">→</span>}
          {due && (
            <span
              className={clsx(
                'rounded px-1.5 py-0.5 text-[11px] font-medium',
                DUE_STYLES[dueTone(due, task.status)],
              )}
            >
              {format(due, 'MMM d')}
            </span>
          )}
          {delegation === 'awaiting' && (
            <span
              title={`Assigned to ${task.manager?.name} as manager, but not passed on to anyone yet`}
              className="rounded-full bg-amber-100 px-2 py-0.5 text-[11px] font-medium text-amber-700"
            >
              Awaiting {managerFirstName}
            </span>
          )}
          {delegation === 'self' && (
            <span
              title={`${task.manager?.name} took this on themselves`}
              className="rounded-full bg-emerald-100 px-2 py-0.5 text-[11px] font-medium text-emerald-700"
            >
              {managerFirstName} picked up
            </span>
          )}
          {task.manager && (
            <span className="ml-auto min-w-0 max-w-full truncate text-[11px] text-slate-400">
              Mgr: {task.manager.name}
            </span>
          )}
          <span
            className={clsx(
              'flex shrink-0 -space-x-1.5',
              !task.manager && 'ml-auto',
            )}
          >
            {task.assignees.length === 0 ? (
              <span className="flex h-6 w-6 shrink-0 items-center justify-center rounded-full border-2 border-white bg-slate-200 text-[10px] font-semibold text-slate-700">
                ?
              </span>
            ) : (
              <>
                {task.assignees.slice(0, 3).map((a) => (
                  <Avatar
                    key={a.userId}
                    name={a.user.name}
                    avatarUrl={a.user.avatarUrl}
                    className="h-6 w-6 border-2 border-white text-[10px] font-semibold"
                  />
                ))}
                {task.assignees.length > 3 && (
                  <span
                    title={task.assignees
                      .slice(3)
                      .map((a) => a.user.name)
                      .join(', ')}
                    className="flex h-6 w-6 shrink-0 items-center justify-center rounded-full border-2 border-white bg-slate-300 text-[10px] font-semibold text-slate-700"
                  >
                    +{task.assignees.length - 3}
                  </span>
                )}
              </>
            )}
          </span>
        </div>
      </button>

      {onStatusChange && (
        <select
          value={task.status}
          onClick={(e) => e.stopPropagation()}
          onChange={(e) => onStatusChange(e.target.value as TaskStatus)}
          className="mt-2 w-full rounded-md border border-slate-200 bg-slate-50 px-2 py-1 text-xs text-slate-700"
        >
          {STATUS_ORDER.map((s) => (
            <option key={s} value={s}>
              {STATUS_LABELS[s]}
            </option>
          ))}
        </select>
      )}
    </div>
  );
}
