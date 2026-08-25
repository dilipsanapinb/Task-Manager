'use client';

import { useState } from 'react';
import { useQuery } from '@tanstack/react-query';
import { apiClient } from '@/lib/api-client';
import { AdminOverviewRange, DashboardSummary, Task } from '@/lib/types';
import { AiQuickAdd } from '@/components/tasks/ai-quick-add';
import { TaskCard } from '@/components/tasks/task-card';
import { TaskDetailModal } from '@/components/tasks/task-detail-modal';
import { Loader2 } from 'lucide-react';

function TaskSection({
  title,
  tasks,
  emptyText,
  accent,
  onSelect,
}: {
  title: string;
  tasks: Task[];
  emptyText: string;
  accent?: boolean;
  onSelect: (id: string) => void;
}) {
  return (
    <section>
      <h2 className={`mb-3 text-sm font-semibold ${accent ? 'text-red-600' : 'text-slate-900'}`}>
        {title} <span className="font-normal text-slate-400">({tasks.length})</span>
      </h2>
      {tasks.length === 0 ? (
        <div className="rounded-lg border border-dashed border-slate-200 p-4 text-sm text-slate-400">
          {emptyText}
        </div>
      ) : (
        <div className="grid grid-cols-1 gap-3 sm:grid-cols-2 lg:grid-cols-3">
          {tasks.map((task) => (
            <TaskCard key={task.id} task={task} onClick={() => onSelect(task.id)} />
          ))}
        </div>
      )}
    </section>
  );
}

const RANGE_OPTIONS: { value: AdminOverviewRange; label: string }[] = [
  { value: AdminOverviewRange.TODAY, label: 'Today' },
  { value: AdminOverviewRange.TOMORROW, label: 'Tomorrow' },
  { value: AdminOverviewRange.THIS_WEEK, label: 'This Week' },
  { value: AdminOverviewRange.UPCOMING_MONTH, label: 'This Month' },
];

export default function DashboardPage() {
  const [selectedTaskId, setSelectedTaskId] = useState<string | null>(null);
  const [range, setRange] = useState<AdminOverviewRange>(AdminOverviewRange.TODAY);

  const dashboardQuery = useQuery({
    queryKey: ['dashboard', 'me'],
    queryFn: async () => (await apiClient.get<DashboardSummary>('/dashboard/me')).data,
  });

  const rangeQuery = useQuery({
    queryKey: ['dashboard', 'me', 'tasks', range],
    queryFn: async () =>
      (await apiClient.get<{ range: string; tasks: Task[] }>('/dashboard/me/tasks', { params: { range } })).data,
  });

  const data = dashboardQuery.data;
  const rangeLabel = RANGE_OPTIONS.find((r) => r.value === range)?.label ?? '';

  return (
    <div className="mx-auto flex max-w-6xl flex-col gap-8">
      <div>
        <h1 className="text-2xl font-semibold text-slate-900">Dashboard</h1>
        <p className="text-sm text-slate-500">Your day at a glance.</p>
      </div>

      <AiQuickAdd />

      {dashboardQuery.isLoading && (
        <div className="flex items-center gap-2 text-sm text-slate-500">
          <Loader2 className="h-4 w-4 animate-spin" /> Loading your dashboard...
        </div>
      )}

      {dashboardQuery.isError && (
        <div className="rounded-lg border border-red-200 bg-red-50 p-4 text-sm text-red-700">
          Couldn&apos;t load your dashboard. Try refreshing.
        </div>
      )}

      {data && (
        <>
          <div className="flex flex-wrap gap-4">
            <div className="rounded-lg border border-slate-200 bg-white px-5 py-3 shadow-sm">
              <p className="text-2xl font-semibold text-slate-900">{data.completedThisWeek}</p>
              <p className="text-xs text-slate-500">Completed this week</p>
            </div>
          </div>

          <div className="flex flex-wrap items-center gap-2">
            <span className="text-sm font-medium text-slate-500">Due:</span>
            {RANGE_OPTIONS.map((r) => (
              <button
                key={r.value}
                type="button"
                onClick={() => setRange(r.value)}
                className={`rounded-full px-3 py-1 text-sm font-medium ${
                  range === r.value
                    ? 'bg-slate-900 text-white'
                    : 'border border-slate-200 bg-white text-slate-600 hover:bg-slate-50'
                }`}
              >
                {r.label}
              </button>
            ))}
          </div>

          {rangeQuery.isLoading ? (
            <div className="flex items-center gap-2 text-sm text-slate-500">
              <Loader2 className="h-4 w-4 animate-spin" /> Loading...
            </div>
          ) : (
            <TaskSection
              title={`Due ${rangeLabel}`}
              tasks={rangeQuery.data?.tasks ?? []}
              emptyText={`Nothing due ${rangeLabel.toLowerCase()}.`}
              onSelect={setSelectedTaskId}
            />
          )}

          <TaskSection
            title="Today"
            tasks={data.today}
            emptyText="Nothing due today. Enjoy the breathing room."
            onSelect={setSelectedTaskId}
          />
          <TaskSection
            title="Overdue"
            tasks={data.overdue}
            emptyText="Nothing overdue."
            accent
            onSelect={setSelectedTaskId}
          />
          <TaskSection
            title="In Progress"
            tasks={data.inProgress}
            emptyText="Nothing in progress right now."
            onSelect={setSelectedTaskId}
          />
          <TaskSection
            title="Blocked"
            tasks={data.blocked}
            emptyText="No blockers. Nice."
            onSelect={setSelectedTaskId}
          />
          <TaskSection
            title="Upcoming"
            tasks={data.upcoming}
            emptyText="Nothing on the horizon yet."
            onSelect={setSelectedTaskId}
          />
        </>
      )}

      <TaskDetailModal taskId={selectedTaskId} onClose={() => setSelectedTaskId(null)} />
    </div>
  );
}
