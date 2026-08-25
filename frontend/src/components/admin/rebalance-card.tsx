'use client';

import { useState } from 'react';
import { useMutation, useQueryClient } from '@tanstack/react-query';
import { fetchRebalanceSuggestion } from '@/lib/rebalance-api';
import { apiClient } from '@/lib/api-client';
import { getErrorMessage } from '@/lib/error';
import { Task } from '@/lib/types';
import { PRIORITY_STYLES } from '@/lib/task-ui';
import { ArrowRight, CheckCircle2, Loader2, Scale } from 'lucide-react';
import clsx from 'clsx';

export function RebalanceCard() {
  const queryClient = useQueryClient();
  const [justReassigned, setJustReassigned] = useState(false);

  const suggestionMutation = useMutation({
    mutationFn: fetchRebalanceSuggestion,
    onSuccess: () => setJustReassigned(false),
  });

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
    onSuccess: () => {
      queryClient.invalidateQueries({ queryKey: ['dashboard'] });
      queryClient.invalidateQueries({ queryKey: ['tasks'] });
      setJustReassigned(true);
    },
  });

  const data = suggestionMutation.data;

  return (
    <div className="rounded-lg border border-slate-200 bg-white p-4">
      <div className="mb-3 flex items-center justify-between">
        <h2 className="flex items-center gap-1.5 text-sm font-semibold text-slate-900">
          <Scale className="h-4 w-4 text-violet-500" />
          Workload rebalancing
        </h2>
        <button
          type="button"
          onClick={() => suggestionMutation.mutate()}
          disabled={suggestionMutation.isPending}
          className="flex items-center gap-1.5 rounded-md bg-slate-900 px-3 py-1.5 text-xs font-medium text-white hover:bg-slate-800 disabled:opacity-50"
        >
          {suggestionMutation.isPending && <Loader2 className="h-3.5 w-3.5 animate-spin" />}
          Get suggestion
        </button>
      </div>

      {suggestionMutation.isError && (
        <p className="text-sm text-red-600">
          {getErrorMessage(suggestionMutation.error, 'Failed to get a suggestion.')}
        </p>
      )}

      {!data && !suggestionMutation.isPending && !suggestionMutation.isError && (
        <p className="text-xs text-slate-400">
          Compares workload scores across the team and suggests one task to move from the most
          loaded person to the least loaded — you confirm before anything changes.
        </p>
      )}

      {data && data.balanced && <p className="text-sm text-slate-600">{data.message}</p>}

      {data && !data.balanced && data.suggestedTask && (
        <div className="rounded-md border border-slate-200 p-3">
          <div className="mb-2 flex items-center gap-2 text-sm">
            <span className="font-medium text-slate-900">{data.fromUser.name}</span>
            <span className="text-xs text-slate-400">(score {data.fromUser.workloadScore})</span>
            <ArrowRight className="h-3.5 w-3.5 text-slate-400" />
            <span className="font-medium text-slate-900">{data.toUser.name}</span>
            <span className="text-xs text-slate-400">(score {data.toUser.workloadScore})</span>
          </div>

          <div className="mb-2 flex items-center gap-2">
            <span
              className={clsx(
                'rounded-full px-2 py-0.5 text-[11px] font-medium',
                PRIORITY_STYLES[data.suggestedTask.priority],
              )}
            >
              {data.suggestedTask.priority}
            </span>
            <span className="text-sm text-slate-700">{data.suggestedTask.title}</span>
          </div>

          <p className="mb-3 text-xs text-slate-500">{data.reason}</p>

          {justReassigned ? (
            <span className="flex items-center gap-1.5 text-xs font-medium text-green-700">
              <CheckCircle2 className="h-3.5 w-3.5" /> Reassigned to {data.toUser.name}
            </span>
          ) : (
            <button
              type="button"
              onClick={() =>
                reassignMutation.mutate({
                  taskId: data.suggestedTask!.id,
                  fromUserId: data.fromUser.id,
                  toUserId: data.toUser.id,
                })
              }
              disabled={reassignMutation.isPending}
              className="flex items-center gap-1.5 rounded-md bg-slate-900 px-3 py-1.5 text-xs font-medium text-white hover:bg-slate-800 disabled:opacity-50"
            >
              {reassignMutation.isPending && <Loader2 className="h-3.5 w-3.5 animate-spin" />}
              Reassign to {data.toUser.name}
            </button>
          )}
          {reassignMutation.isError && (
            <p className="mt-2 text-xs text-red-600">
              {getErrorMessage(reassignMutation.error, 'Failed to reassign.')}
            </p>
          )}
        </div>
      )}
    </div>
  );
}
