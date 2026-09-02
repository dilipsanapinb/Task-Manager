'use client';

import { useQuery } from '@tanstack/react-query';
import { fetchAdminTaskOverview } from '@/lib/admin-api';
import { getErrorMessage } from '@/lib/error';
import { AdminOverviewRange } from '@/lib/types';
import { TaskCard } from '@/components/tasks/task-card';
import { Loader2 } from 'lucide-react';

export const RANGE_OPTIONS: { value: AdminOverviewRange; label: string }[] = [
  { value: AdminOverviewRange.TODAY, label: 'Today' },
  { value: AdminOverviewRange.TOMORROW, label: 'Tomorrow' },
  { value: AdminOverviewRange.THIS_WEEK, label: 'This week' },
  { value: AdminOverviewRange.NEXT_FORTNIGHT, label: 'Next fortnight' },
  { value: AdminOverviewRange.UPCOMING_MONTH, label: 'Upcoming month' },
];

interface AdminTaskOverviewProps {
  range: AdminOverviewRange;
  onSelectTask?: (taskId: string) => void;
}

export function AdminTaskOverview({ range, onSelectTask }: AdminTaskOverviewProps) {
  const overviewQuery = useQuery({
    queryKey: ['dashboard', 'admin', 'tasks', range],
    queryFn: () => fetchAdminTaskOverview(range),
  });

  const totalTasks = overviewQuery.data?.members.reduce((sum, m) => sum + m.tasks.length, 0) ?? 0;
  const rangeLabel = RANGE_OPTIONS.find((r) => r.value === range)?.label ?? range;

  return (
    <div className="mt-8">
      <div className="mb-3 flex items-center justify-between">
        <h2 className="text-sm font-semibold text-slate-900">
          Task overview by user &middot; {rangeLabel}
        </h2>
        {overviewQuery.data && (
          <span className="text-xs text-slate-500">
            {totalTasks} task{totalTasks === 1 ? '' : 's'}
          </span>
        )}
      </div>

      {overviewQuery.isLoading && (
        <div className="flex items-center gap-2 text-sm text-slate-500">
          <Loader2 className="h-4 w-4 animate-spin" /> Loading...
        </div>
      )}

      {overviewQuery.isError && (
        <div className="rounded-md border border-red-200 bg-red-50 px-3 py-2 text-sm text-red-700">
          {getErrorMessage(overviewQuery.error, 'Failed to load task overview.')}
        </div>
      )}

      {overviewQuery.data && (
        <div className="space-y-4">
          {overviewQuery.data.members.map((m) => (
            <div key={m.user.id} className="rounded-lg border border-slate-200 bg-white p-4">
              <div className="mb-3 flex items-center justify-between">
                <div>
                  <p className="text-sm font-medium text-slate-900">{m.user.name}</p>
                  <p className="text-xs text-slate-500">{m.user.role}</p>
                </div>
                <span className="rounded-full bg-slate-100 px-2 py-0.5 text-xs font-medium text-slate-600">
                  {m.tasks.length} task{m.tasks.length === 1 ? '' : 's'}
                </span>
              </div>

              {m.tasks.length === 0 ? (
                <p className="text-xs text-slate-400">Nothing due in this window.</p>
              ) : (
                <div className="grid grid-cols-1 gap-2 sm:grid-cols-2 lg:grid-cols-3">
                  {m.tasks.map((task) => (
                    <TaskCard
                      key={task.id}
                      task={task}
                      onClick={onSelectTask ? () => onSelectTask(task.id) : undefined}
                    />
                  ))}
                </div>
              )}
            </div>
          ))}
          {overviewQuery.data.members.length === 0 && (
            <p className="text-sm text-slate-400">No team members to show.</p>
          )}
        </div>
      )}
    </div>
  );
}
