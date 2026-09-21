'use client';

import { Suspense, useEffect, useMemo, useState } from 'react';
import Link from 'next/link';
import { useSearchParams } from 'next/navigation';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { apiClient } from '@/lib/api-client';
import {
  AdminOverviewRange,
  ChangeApproval,
  Project,
  Role,
  StatusChangeEntry,
  Task,
  TaskStatus,
  User,
} from '@/lib/types';
import { useAuthStore } from '@/store/auth-store';
import { TaskCard } from '@/components/tasks/task-card';
import { TaskFormModal } from '@/components/tasks/task-form-modal';
import { TaskDetailModal } from '@/components/tasks/task-detail-modal';
import { StatusChangeDialog } from '@/components/tasks/status-change-dialog';
import { getErrorMessage } from '@/lib/error';
import { AdminTaskOverview, RANGE_OPTIONS } from '@/components/admin/task-overview';
import {
  BLOCKER_CATEGORY_LABELS,
  PRIORITY_ORDER,
  STATUS_LABELS,
  STATUS_ORDER,
  TYPE_LABELS,
  TYPE_ORDER,
} from '@/lib/task-ui';
import { fetchTeams } from '@/lib/teams-api';
import { fetchBlockers } from '@/lib/admin-api';
import { SENIORITY_LABELS, SENIORITY_STYLES } from '@/lib/user-ui';
import { formatDistanceToNow, parseISO } from 'date-fns';
import { AlertTriangle, Plus } from 'lucide-react';
import clsx from 'clsx';

// useSearchParams (for the ?taskId= notification deep link) opts this page
// out of static prerendering unless wrapped in Suspense — see Next.js docs
// for useSearchParams.
export default function TasksPage() {
  return (
    <Suspense fallback={null}>
      <TasksBoard />
    </Suspense>
  );
}

function TasksBoard() {
  const queryClient = useQueryClient();
  const searchParams = useSearchParams();
  const user = useAuthStore((s) => s.user);
  const isManager = user?.role === Role.ADMIN || user?.role === Role.TEAM_LEAD;
  const isAdmin = user?.role === Role.ADMIN;
  const [assigneeId, setAssigneeId] = useState('');
  const [managerId, setManagerId] = useState('');
  const [delegation, setDelegation] = useState('');
  const [teamId, setTeamId] = useState('');
  const [projectId, setProjectId] = useState('');
  const [priority, setPriority] = useState('');
  const [type, setType] = useState('');
  const [overviewRange, setOverviewRange] = useState<AdminOverviewRange>(AdminOverviewRange.TODAY);
  const [activeTab, setActiveTab] = useState<'board' | 'overview' | 'blockers' | 'changes'>('board');
  const [formOpen, setFormOpen] = useState(false);
  const [selectedTaskId, setSelectedTaskId] = useState<string | null>(null);
  const [pendingStatusChange, setPendingStatusChange] = useState<{
    taskId: string;
    fromStatus: TaskStatus;
    toStatus: TaskStatus;
  } | null>(null);
  const [statusChangeReason, setStatusChangeReason] = useState('');

  // Deep link from a notification, e.g. /tasks?taskId=abc123, or from a
  // team's/project's "View tasks" link, e.g. /tasks?teamId=abc123 or
  // /tasks?projectId=abc123.
  useEffect(() => {
    const taskId = searchParams.get('taskId');
    if (taskId) {
      setSelectedTaskId(taskId);
    }
    const teamIdParam = searchParams.get('teamId');
    if (teamIdParam) {
      setTeamId(teamIdParam);
    }
    const projectIdParam = searchParams.get('projectId');
    if (projectIdParam) {
      setProjectId(projectIdParam);
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  const usersQuery = useQuery({
    queryKey: ['users'],
    queryFn: async () => (await apiClient.get<User[]>('/users')).data,
  });
  const projectsQuery = useQuery({
    queryKey: ['projects'],
    queryFn: async () => (await apiClient.get<Project[]>('/projects')).data,
  });
  const teamsQuery = useQuery({
    queryKey: ['teams'],
    queryFn: fetchTeams,
  });

  const tasksQuery = useQuery({
    queryKey: ['tasks', { assigneeId, managerId, delegation, teamId, projectId, priority, type }],
    queryFn: async () => {
      const params: Record<string, string> = {};
      if (assigneeId) params.assigneeId = assigneeId;
      if (managerId) params.managerId = managerId;
      if (delegation) params.delegation = delegation;
      if (teamId) params.teamId = teamId;
      if (projectId) params.projectId = projectId;
      if (priority) params.priority = priority;
      if (type) params.type = type;
      return (await apiClient.get<Task[]>('/tasks', { params })).data;
    },
  });

  const statusChangesQuery = useQuery({
    queryKey: ['tasks', 'status-changes'],
    queryFn: async () => (await apiClient.get<StatusChangeEntry[]>('/tasks/status-changes')).data,
    enabled: activeTab === 'changes',
  });

  const blockersQuery = useQuery({
    queryKey: ['dashboard', 'admin', 'blockers'],
    queryFn: fetchBlockers,
    enabled: activeTab === 'blockers' && isManager,
  });

  const statusMutation = useMutation({
    mutationFn: async ({ id, status, reason }: { id: string; status: TaskStatus; reason: string }) =>
      (
        await apiClient.patch<Task>(`/tasks/${id}`, {
          status,
          // BLOCKED already has its own dedicated reason field on the task;
          // every other transition uses the generic status-change reason.
          ...(status === 'BLOCKED' ? { blockedReason: reason } : { statusChangeReason: reason }),
        })
      ).data,
    onSuccess: () => {
      queryClient.invalidateQueries({ queryKey: ['tasks'] });
      queryClient.invalidateQueries({ queryKey: ['dashboard'] });
      setPendingStatusChange(null);
      setStatusChangeReason('');
    },
  });

  const approveMutation = useMutation({
    mutationFn: async (id: string) =>
      (await apiClient.post<Task>(`/tasks/${id}/approve`)).data,
    onSuccess: () => {
      queryClient.invalidateQueries({ queryKey: ['tasks'] });
      queryClient.invalidateQueries({ queryKey: ['dashboard'] });
    },
  });

  const rejectMutation = useMutation({
    mutationFn: async (id: string) =>
      (await apiClient.post<Task>(`/tasks/${id}/reject`)).data,
    onSuccess: () => {
      queryClient.invalidateQueries({ queryKey: ['tasks'] });
      queryClient.invalidateQueries({ queryKey: ['dashboard'] });
    },
  });

  // Pending/rejected change requests live in the "Application Changes" section
  // (approved ones flow into the normal status board below).
  const changeRequests = useMemo(
    () =>
      (tasksQuery.data ?? []).filter(
        (t) => t.isChangeRequest && t.approvalStatus !== ChangeApproval.APPROVED,
      ),
    [tasksQuery.data],
  );

  const columns = useMemo(() => {
    const map: Record<TaskStatus, Task[]> = {
      BACKLOG: [],
      TODO: [],
      RESEARCH: [],
      IN_PROGRESS: [],
      BLOCKED: [],
      REVIEW: [],
      TESTING: [],
      DONE: [],
    };
    for (const task of tasksQuery.data ?? []) {
      if (task.isChangeRequest && task.approvalStatus !== ChangeApproval.APPROVED) {
        continue;
      }
      map[task.status].push(task);
    }
    return map;
  }, [tasksQuery.data]);

  const filterSelectClass =
    'rounded-md border border-slate-200 bg-white px-3 py-1.5 text-sm';

  return (
    <div className="flex h-full flex-col gap-4">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div>
          <h1 className="text-2xl font-semibold text-slate-900">Tasks</h1>
          <p className="text-sm text-slate-500">Track and manage work across your team.</p>
        </div>
        <button
          onClick={() => setFormOpen(true)}
          className="flex items-center gap-1.5 rounded-md bg-slate-900 px-4 py-2 text-sm font-medium text-white hover:bg-slate-800"
        >
          <Plus className="h-4 w-4" /> New Task
        </button>
      </div>

      <div className="flex gap-1 border-b border-slate-200">
        <button
          type="button"
          onClick={() => setActiveTab('board')}
          className={`rounded-t-md border-b-2 px-4 py-2 text-sm font-medium ${
            activeTab === 'board'
              ? 'border-slate-900 text-slate-900'
              : 'border-transparent text-slate-500 hover:text-slate-700'
          }`}
        >
          Board
        </button>
        {isManager && (
          <button
            type="button"
            onClick={() => setActiveTab('overview')}
            className={`rounded-t-md border-b-2 px-4 py-2 text-sm font-medium ${
              activeTab === 'overview'
                ? 'border-slate-900 text-slate-900'
                : 'border-transparent text-slate-500 hover:text-slate-700'
            }`}
          >
            Overview
          </button>
        )}
        {isManager && (
          <button
            type="button"
            onClick={() => setActiveTab('blockers')}
            className={`rounded-t-md border-b-2 px-4 py-2 text-sm font-medium ${
              activeTab === 'blockers'
                ? 'border-slate-900 text-slate-900'
                : 'border-transparent text-slate-500 hover:text-slate-700'
            }`}
          >
            Blockers
          </button>
        )}
        <button
          type="button"
          onClick={() => setActiveTab('changes')}
          className={`rounded-t-md border-b-2 px-4 py-2 text-sm font-medium ${
            activeTab === 'changes'
              ? 'border-slate-900 text-slate-900'
              : 'border-transparent text-slate-500 hover:text-slate-700'
          }`}
        >
          Status changes
        </button>
      </div>

      {activeTab === 'blockers' && isManager ? (
        <div className="flex flex-col gap-4">
          {blockersQuery.isLoading && (
            <p className="text-sm text-slate-500">Loading blockers...</p>
          )}
          {blockersQuery.isError && (
            <p className="text-sm text-red-600">
              {getErrorMessage(blockersQuery.error, 'Failed to load blockers.')}
            </p>
          )}
          {blockersQuery.data && blockersQuery.data.length === 0 && (
            <div className="flex flex-col items-center justify-center rounded-lg border border-dashed border-slate-300 bg-white py-16 text-center">
              <p className="text-sm font-medium text-slate-900">No one is currently blocked.</p>
            </div>
          )}
          {blockersQuery.data?.map((person) => (
            <div
              key={person.user.id}
              className="rounded-lg border border-slate-200 bg-white p-4 shadow-sm"
            >
              <div className="mb-3 flex items-center justify-between">
                <div className="flex items-center gap-2">
                  <h2 className="text-sm font-semibold text-slate-900">{person.user.name}</h2>
                  {person.user.seniority && (
                    <span
                      className={clsx(
                        'rounded-full px-2 py-0.5 text-[11px] font-medium',
                        SENIORITY_STYLES[person.user.seniority],
                      )}
                    >
                      {SENIORITY_LABELS[person.user.seniority]}
                    </span>
                  )}
                </div>
                <span className="flex items-center gap-1 text-xs font-medium text-red-600">
                  <AlertTriangle className="h-3.5 w-3.5" />
                  {person.blockers.length} blocker{person.blockers.length === 1 ? '' : 's'}
                </span>
              </div>

              <div className="flex flex-col gap-2">
                {person.blockers.map((b) => (
                  <button
                    key={b.taskId}
                    type="button"
                    onClick={() => setSelectedTaskId(b.taskId)}
                    className="flex flex-col gap-1 rounded-md border border-slate-200 px-3 py-2 text-left hover:bg-slate-50"
                  >
                    <div className="flex items-center justify-between gap-2">
                      <p className="text-sm font-medium text-slate-900">
                        <span className="text-slate-400">#{b.sequenceNumber}</span> {b.title}
                      </p>
                      <span className="shrink-0 text-xs text-slate-500">{b.blockedHours}h</span>
                    </div>
                    <div className="flex items-center gap-2 text-xs text-slate-500">
                      {b.project && <span>{b.project.name}</span>}
                      {b.category && (
                        <span className="rounded-full bg-amber-100 px-2 py-0.5 font-medium text-amber-700">
                          {BLOCKER_CATEGORY_LABELS[b.category]}
                        </span>
                      )}
                      {b.reason && <span className="text-red-600">{b.reason}</span>}
                    </div>
                  </button>
                ))}
              </div>
            </div>
          ))}
        </div>
      ) : activeTab === 'changes' ? (
        <div className="flex flex-col gap-2">
          {statusChangesQuery.isLoading && (
            <p className="text-sm text-slate-500">Loading status changes...</p>
          )}
          {statusChangesQuery.isError && (
            <p className="text-sm text-red-600">Couldn&apos;t load status changes.</p>
          )}
          {statusChangesQuery.data && statusChangesQuery.data.length === 0 && (
            <p className="text-sm text-slate-400">No status changes yet.</p>
          )}
          {statusChangesQuery.data?.map((entry) => (
            <Link
              key={entry.id}
              href={`/tasks?taskId=${entry.task.id}`}
              className="flex flex-col gap-1 rounded-md border border-slate-200 bg-white px-3 py-2 hover:bg-slate-50"
            >
              <div className="flex items-center justify-between gap-2">
                <p className="text-sm font-medium text-slate-900">
                  <span className="text-slate-400">#{entry.task.sequenceNumber}</span>{' '}
                  {entry.task.title}
                </p>
                <span className="shrink-0 text-xs text-slate-400">
                  {formatDistanceToNow(parseISO(entry.createdAt), { addSuffix: true })}
                </span>
              </div>
              <p className="text-xs text-slate-500">
                {entry.user?.name ?? 'System'} moved it from{' '}
                <span className="font-medium text-slate-700">
                  {entry.oldValue ? STATUS_LABELS[entry.oldValue as TaskStatus] : '—'}
                </span>{' '}
                to{' '}
                <span className="font-medium text-slate-700">
                  {entry.newValue ? STATUS_LABELS[entry.newValue as TaskStatus] : '—'}
                </span>
              </p>
              {entry.note && (
                <p className="text-xs text-slate-400">&ldquo;{entry.note}&rdquo;</p>
              )}
            </Link>
          ))}
        </div>
      ) : activeTab === 'overview' && isManager ? (
        <div className="flex flex-col gap-4">
          <div className="flex flex-wrap items-center gap-2">
            <select
              value={overviewRange}
              onChange={(e) => setOverviewRange(e.target.value as AdminOverviewRange)}
              className={filterSelectClass}
            >
              {RANGE_OPTIONS.map((r) => (
                <option key={r.value} value={r.value}>
                  {r.label}
                </option>
              ))}
            </select>
          </div>
          <AdminTaskOverview range={overviewRange} onSelectTask={setSelectedTaskId} />
        </div>
      ) : (
        <>
          <div className="flex flex-wrap gap-2">
            {isManager && (
              <select
                value={assigneeId}
                onChange={(e) => setAssigneeId(e.target.value)}
                className={filterSelectClass}
              >
                <option value="">All assignees</option>
                <option value="none">— Unassigned —</option>
                {usersQuery.data?.map((u) => (
                  <option key={u.id} value={u.id}>
                    {u.name}
                  </option>
                ))}
              </select>
            )}
            {isManager && (
              <select
                value={managerId}
                onChange={(e) => setManagerId(e.target.value)}
                className={filterSelectClass}
              >
                <option value="">All managers</option>
                <option value="none">— No manager —</option>
                {usersQuery.data?.map((u) => (
                  <option key={u.id} value={u.id}>
                    {u.name}
                  </option>
                ))}
              </select>
            )}
            {isManager && (
              <select
                value={delegation}
                onChange={(e) => setDelegation(e.target.value)}
                className={filterSelectClass}
              >
                <option value="">Any delegation</option>
                <option value="awaiting">Awaiting delegation</option>
              </select>
            )}
            <select
              value={teamId}
              onChange={(e) => setTeamId(e.target.value)}
              className={filterSelectClass}
            >
              <option value="">All teams</option>
              <option value="none">— No team —</option>
              {teamsQuery.data?.map((t) => (
                <option key={t.id} value={t.id}>
                  {t.name}
                </option>
              ))}
            </select>
            <select
              value={projectId}
              onChange={(e) => setProjectId(e.target.value)}
              className={filterSelectClass}
            >
              <option value="">All projects</option>
              <option value="none">— No project —</option>
              {projectsQuery.data?.map((p) => (
                <option key={p.id} value={p.id}>
                  {p.name}
                </option>
              ))}
            </select>
            <select
              value={type}
              onChange={(e) => setType(e.target.value)}
              className={filterSelectClass}
            >
              <option value="">All types</option>
              {TYPE_ORDER.map((t) => (
                <option key={t} value={t}>
                  {TYPE_LABELS[t]}
                </option>
              ))}
            </select>
            <select
              value={priority}
              onChange={(e) => setPriority(e.target.value)}
              className={filterSelectClass}
            >
              <option value="">All priorities</option>
              {PRIORITY_ORDER.map((p) => (
                <option key={p} value={p}>
                  {p}
                </option>
              ))}
            </select>
          </div>

          {tasksQuery.isLoading && <p className="text-sm text-slate-500">Loading tasks...</p>}
          {tasksQuery.isError && <p className="text-sm text-red-600">Couldn&apos;t load tasks.</p>}

          <div className="min-h-0 flex-1 overflow-x-auto pb-4">
            <div className="flex h-full min-w-max gap-3 sm:gap-4">
              <div className="flex h-full w-[min(82vw,280px)] shrink-0 flex-col rounded-lg border border-violet-200 bg-violet-50/60 p-3 sm:w-64 md:w-72">
                <h2 className="mb-3 flex shrink-0 items-center justify-between text-xs font-semibold uppercase tracking-wide text-violet-700">
                  Application Changes
                  <span className="rounded-full bg-violet-200 px-1.5 py-0.5 text-[10px] text-violet-700">
                    {changeRequests.length}
                  </span>
                </h2>
                <div className="flex min-h-0 flex-1 flex-col gap-2 overflow-y-auto pr-0.5">
                  {changeRequests.map((task) => (
                    <div key={task.id} className="min-w-0 shrink-0 rounded-lg border border-slate-200 bg-white p-3 shadow-sm">
                      <button
                        type="button"
                        onClick={() => setSelectedTaskId(task.id)}
                        className="block w-full text-left"
                      >
                        <p className="break-words text-sm font-medium text-slate-900 [overflow-wrap:anywhere]">{task.title}</p>
                        <p className="mt-1 text-xs text-slate-500">
                          by {task.creator?.name ?? 'Unknown'}
                          <span className="ml-2 rounded-full bg-slate-100 px-1.5 py-0.5 text-[10px]">
                            {task.priority}
                          </span>
                        </p>
                        {task.tags && task.tags.length > 0 && (
                          <div className="mt-1.5 flex flex-wrap gap-1">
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
                      </button>
                      <div className="mt-2 flex items-center gap-2">
                        {task.approvalStatus === ChangeApproval.REJECTED ? (
                          <span className="rounded-full bg-red-100 px-2 py-0.5 text-[10px] font-medium text-red-700">
                            Rejected
                          </span>
                        ) : (
                          <span className="rounded-full bg-amber-100 px-2 py-0.5 text-[10px] font-medium text-amber-700">
                            Awaiting approval
                          </span>
                        )}
                        {isAdmin && (
                          <div className="ml-auto flex gap-1.5">
                            <button
                              type="button"
                              onClick={() => approveMutation.mutate(task.id)}
                              disabled={approveMutation.isPending || rejectMutation.isPending}
                              className="rounded-md bg-green-600 px-2.5 py-1 text-xs font-medium text-white hover:bg-green-700 disabled:opacity-50"
                            >
                              Approve
                            </button>
                            {task.approvalStatus !== ChangeApproval.REJECTED && (
                              <button
                                type="button"
                                onClick={() => rejectMutation.mutate(task.id)}
                                disabled={approveMutation.isPending || rejectMutation.isPending}
                                className="rounded-md bg-red-600 px-2.5 py-1 text-xs font-medium text-white hover:bg-red-700 disabled:opacity-50"
                              >
                                Reject
                              </button>
                            )}
                          </div>
                        )}
                      </div>
                    </div>
                  ))}
                  {changeRequests.length === 0 && (
                    <p className="shrink-0 rounded-md border border-dashed border-violet-200 p-3 text-center text-xs text-violet-400">
                      Empty
                    </p>
                  )}
                </div>
              </div>
              {STATUS_ORDER.map((status) => (
                <div
                  key={status}
                  className="flex h-full w-[min(82vw,280px)] shrink-0 flex-col rounded-lg bg-slate-100/60 p-3 sm:w-64 md:w-72"
                >
                  <h2 className="mb-3 flex shrink-0 items-center justify-between text-xs font-semibold uppercase tracking-wide text-slate-500">
                    {STATUS_LABELS[status]}
                    <span className="rounded-full bg-slate-200 px-1.5 py-0.5 text-[10px] text-slate-600">
                      {columns[status].length}
                    </span>
                  </h2>
                  <div className="flex min-h-0 flex-1 flex-col gap-2 overflow-y-auto pr-0.5">
                    {columns[status].map((task) => (
                      <TaskCard
                        key={task.id}
                        task={task}
                        onClick={() => setSelectedTaskId(task.id)}
                        onStatusChange={(newStatus) =>
                          setPendingStatusChange({
                            taskId: task.id,
                            fromStatus: task.status,
                            toStatus: newStatus,
                          })
                        }
                      />
                    ))}
                    {columns[status].length === 0 && (
                      <p className="shrink-0 rounded-md border border-dashed border-slate-200 p-3 text-center text-xs text-slate-400">
                        Empty
                      </p>
                    )}
                  </div>
                </div>
              ))}
            </div>
          </div>
        </>
      )}

      <TaskFormModal open={formOpen} onClose={() => setFormOpen(false)} />
      <TaskDetailModal
        taskId={selectedTaskId}
        onClose={() => setSelectedTaskId(null)}
        onSelectTask={setSelectedTaskId}
      />
      {pendingStatusChange && (
        <StatusChangeDialog
          open={!!pendingStatusChange}
          fromStatus={pendingStatusChange.fromStatus}
          toStatus={pendingStatusChange.toStatus}
          reason={statusChangeReason}
          onReasonChange={setStatusChangeReason}
          pending={statusMutation.isPending}
          error={
            statusMutation.isError
              ? getErrorMessage(statusMutation.error, 'Failed to change status.')
              : null
          }
          onConfirm={() =>
            statusMutation.mutate({
              id: pendingStatusChange.taskId,
              status: pendingStatusChange.toStatus,
              reason: statusChangeReason,
            })
          }
          onCancel={() => {
            setPendingStatusChange(null);
            setStatusChangeReason('');
          }}
        />
      )}
    </div>
  );
}
