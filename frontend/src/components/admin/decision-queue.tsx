'use client';

import { useState } from 'react';
import Link from 'next/link';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { fetchDecisionQueue } from '@/lib/decision-queue-api';
import { apiClient } from '@/lib/api-client';
import { getErrorMessage } from '@/lib/error';
import { PRIORITY_STYLES } from '@/lib/task-ui';
import { DecisionQueueItem, Task } from '@/lib/types';
import {
  AlertTriangle,
  ArrowRight,
  Bell,
  CheckCircle2,
  ClipboardCheck,
  Loader2,
  Scale,
  TrendingDown,
  XCircle,
} from 'lucide-react';
import clsx from 'clsx';

const ICON_BY_TYPE: Record<DecisionQueueItem['type'], React.ComponentType<{ className?: string }>> = {
  REBALANCE: Scale,
  PENDING_APPROVAL: ClipboardCheck,
  STALE_BLOCKER: AlertTriangle,
  DECLINING_PROJECT: TrendingDown,
  OVERDUE_STALE: AlertTriangle,
};

function itemKey(item: DecisionQueueItem): string {
  switch (item.type) {
    case 'REBALANCE':
      return `rebalance-${item.suggestedTask?.id ?? item.fromUser.id}`;
    case 'PENDING_APPROVAL':
      return `approval-${item.taskId}`;
    case 'STALE_BLOCKER':
      return `blocker-${item.taskId}`;
    case 'DECLINING_PROJECT':
      return `project-${item.projectId}`;
    case 'OVERDUE_STALE':
      return `overdue-${item.taskId}`;
  }
}

export function DecisionQueue() {
  const queryClient = useQueryClient();
  const [nudged, setNudged] = useState<Set<string>>(new Set());

  const queueQuery = useQuery({
    queryKey: ['decision-queue'],
    queryFn: fetchDecisionQueue,
  });

  const invalidateAfterAction = () => {
    queryClient.invalidateQueries({ queryKey: ['decision-queue'] });
    queryClient.invalidateQueries({ queryKey: ['dashboard'] });
    queryClient.invalidateQueries({ queryKey: ['tasks'] });
  };

  const reassignMutation = useMutation({
    mutationFn: async ({
      taskId,
      fromUserId,
      toUserId,
    }: {
      taskId: string;
      fromUserId: string;
      toUserId: string;
    }) => {
      // Swap the overloaded person out for the suggested one within the
      // task's current assignee set, rather than replacing the whole set —
      // preserves any other co-assignees already on the task.
      const task = (await apiClient.get<Task>(`/tasks/${taskId}`)).data;
      const assigneeIds = [
        ...task.assignees.map((a) => a.userId).filter((id) => id !== fromUserId),
        toUserId,
      ];
      return (await apiClient.patch(`/tasks/${taskId}`, { assigneeIds })).data;
    },
    onSuccess: invalidateAfterAction,
  });

  const approveMutation = useMutation({
    mutationFn: async (taskId: string) => (await apiClient.post(`/tasks/${taskId}/approve`)).data,
    onSuccess: invalidateAfterAction,
  });

  const rejectMutation = useMutation({
    mutationFn: async (taskId: string) => (await apiClient.post(`/tasks/${taskId}/reject`)).data,
    onSuccess: invalidateAfterAction,
  });

  const nudgeMutation = useMutation({
    mutationFn: async (taskId: string) => (await apiClient.post(`/tasks/${taskId}/nudge`)).data,
    onSuccess: (_data, taskId) => setNudged((prev) => new Set(prev).add(taskId)),
  });

  const items = queueQuery.data?.items ?? [];

  return (
    <div className="rounded-lg border border-slate-200 bg-white p-4">
      <div className="mb-3 flex items-center justify-between">
        <h2 className="flex items-center gap-1.5 text-sm font-semibold text-slate-900">
          <Bell className="h-4 w-4 text-violet-500" />
          Needs your decision
        </h2>
        {queueQuery.isFetching && <Loader2 className="h-3.5 w-3.5 animate-spin text-slate-400" />}
      </div>

      {queueQuery.isLoading && <p className="text-xs text-slate-400">Checking the team...</p>}
      {queueQuery.isError && (
        <p className="text-sm text-red-600">
          {getErrorMessage(queueQuery.error, 'Failed to load the decision queue.')}
        </p>
      )}

      {queueQuery.data && items.length === 0 && (
        <p className="text-sm text-slate-500">
          Nothing needs your attention right now — check back tomorrow.
        </p>
      )}

      <div className="flex flex-col gap-2">
        {items.map((item) => {
          const Icon = ICON_BY_TYPE[item.type];
          return (
            <div
              key={itemKey(item)}
              className="flex flex-col gap-2 rounded-md border border-slate-200 p-3 sm:flex-row sm:items-center sm:justify-between"
            >
              <div className="flex items-start gap-2">
                <Icon className="mt-0.5 h-4 w-4 shrink-0 text-slate-400" />
                <div className="text-sm text-slate-700">
                  {item.type === 'REBALANCE' && (
                    <>
                      <span className="font-medium text-slate-900">{item.fromUser.name}</span> is
                      overloaded (score {item.fromUser.workloadScore}) —{' '}
                      {item.suggestedTask ? (
                        <>
                          move &ldquo;{item.suggestedTask.title}&rdquo; to{' '}
                          <span className="font-medium text-slate-900">{item.toUser.name}</span>
                        </>
                      ) : (
                        'a rebalance is suggested'
                      )}
                      <p className="mt-0.5 text-xs text-slate-500">{item.reason}</p>
                    </>
                  )}
                  {item.type === 'PENDING_APPROVAL' && (
                    <>
                      <span
                        className={clsx(
                          'mr-1.5 rounded-full px-2 py-0.5 text-[11px] font-medium',
                          PRIORITY_STYLES[item.priority],
                        )}
                      >
                        {item.priority}
                      </span>
                      &ldquo;{item.title}&rdquo; filed by {item.filedBy} — awaiting approval
                    </>
                  )}
                  {item.type === 'STALE_BLOCKER' && (
                    <>
                      &ldquo;{item.title}&rdquo; ({item.assigneeName}) has been blocked for{' '}
                      {item.blockedHours}h
                    </>
                  )}
                  {item.type === 'DECLINING_PROJECT' && (
                    <>
                      <span className="font-medium text-slate-900">{item.name}</span> health is
                      declining ({item.prevScore} → {item.currentScore})
                    </>
                  )}
                  {item.type === 'OVERDUE_STALE' && (
                    <>
                      &ldquo;{item.title}&rdquo; ({item.assigneeName}) is {item.daysOverdue}d
                      overdue with no activity
                    </>
                  )}
                </div>
              </div>

              <div className="flex shrink-0 items-center gap-2 pl-6 sm:pl-0">
                {item.type === 'REBALANCE' && item.suggestedTask && (
                  <button
                    type="button"
                    onClick={() =>
                      reassignMutation.mutate({
                        taskId: item.suggestedTask!.id,
                        fromUserId: item.fromUser.id,
                        toUserId: item.toUser.id,
                      })
                    }
                    disabled={reassignMutation.isPending}
                    className="flex items-center gap-1 rounded-md bg-slate-900 px-2.5 py-1 text-xs font-medium text-white hover:bg-slate-800 disabled:opacity-50"
                  >
                    {reassignMutation.isPending && <Loader2 className="h-3 w-3 animate-spin" />}
                    Reassign
                    <ArrowRight className="h-3 w-3" />
                  </button>
                )}

                {item.type === 'PENDING_APPROVAL' && (
                  <>
                    <button
                      type="button"
                      onClick={() => approveMutation.mutate(item.taskId)}
                      disabled={approveMutation.isPending || rejectMutation.isPending}
                      className="flex items-center gap-1 rounded-md bg-slate-900 px-2.5 py-1 text-xs font-medium text-white hover:bg-slate-800 disabled:opacity-50"
                    >
                      <CheckCircle2 className="h-3 w-3" />
                      Approve
                    </button>
                    <button
                      type="button"
                      onClick={() => rejectMutation.mutate(item.taskId)}
                      disabled={approveMutation.isPending || rejectMutation.isPending}
                      className="flex items-center gap-1 rounded-md border border-slate-200 px-2.5 py-1 text-xs font-medium text-slate-600 hover:bg-slate-50 disabled:opacity-50"
                    >
                      <XCircle className="h-3 w-3" />
                      Reject
                    </button>
                  </>
                )}

                {item.type === 'STALE_BLOCKER' &&
                  (nudged.has(item.taskId) ? (
                    <span className="flex items-center gap-1 text-xs font-medium text-green-700">
                      <CheckCircle2 className="h-3 w-3" /> Nudged
                    </span>
                  ) : (
                    <button
                      type="button"
                      onClick={() => nudgeMutation.mutate(item.taskId)}
                      disabled={nudgeMutation.isPending}
                      className="flex items-center gap-1 rounded-md border border-slate-200 px-2.5 py-1 text-xs font-medium text-slate-600 hover:bg-slate-50 disabled:opacity-50"
                    >
                      {nudgeMutation.isPending && <Loader2 className="h-3 w-3 animate-spin" />}
                      Nudge again
                    </button>
                  ))}

                {(item.type === 'STALE_BLOCKER' || item.type === 'OVERDUE_STALE') && (
                  <Link
                    href={`/tasks?taskId=${item.taskId}`}
                    className="rounded-md border border-slate-200 px-2.5 py-1 text-xs font-medium text-slate-600 hover:bg-slate-50"
                  >
                    View task
                  </Link>
                )}

                {item.type === 'DECLINING_PROJECT' && (
                  <Link
                    href={`/projects?projectId=${item.projectId}`}
                    className="rounded-md border border-slate-200 px-2.5 py-1 text-xs font-medium text-slate-600 hover:bg-slate-50"
                  >
                    View project
                  </Link>
                )}
              </div>
            </div>
          );
        })}
      </div>

      {(reassignMutation.isError ||
        approveMutation.isError ||
        rejectMutation.isError ||
        nudgeMutation.isError) && (
        <p className="mt-2 text-xs text-red-600">
          {getErrorMessage(
            reassignMutation.error ?? approveMutation.error ?? rejectMutation.error ?? nudgeMutation.error,
            'That action failed.',
          )}
        </p>
      )}
    </div>
  );
}
