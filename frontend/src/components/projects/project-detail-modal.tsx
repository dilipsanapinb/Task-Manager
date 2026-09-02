'use client';

import { useEffect, useMemo, useState } from 'react';
import Link from 'next/link';
import { useForm } from 'react-hook-form';
import { zodResolver } from '@hookform/resolvers/zod';
import { z } from 'zod';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { apiClient } from '@/lib/api-client';
import { Project, Role, TaskStatus } from '@/lib/types';
import { fetchUsers } from '@/lib/users-api';
import { useAuthStore } from '@/store/auth-store';
import { PRIORITY_ORDER, STATUS_LABELS, STATUS_ORDER } from '@/lib/task-ui';
import { Modal } from '@/components/ui/modal';
import { ProjectHealthPanel } from '@/components/projects/project-health-panel';
import { ProjectHealthTrend } from '@/components/projects/project-health-trend';
import { MarkdownInput } from '@/components/shared/markdown-input';
import { getErrorMessage } from '@/lib/error';
import { copyToClipboard } from '@/lib/clipboard';
import { ArrowRight, Check, Copy, Loader2, UserMinus, UserPlus } from 'lucide-react';

type ProjectDetail = Project & { taskCounts: Partial<Record<TaskStatus, number>> };

const schema = z.object({
  name: z.string().min(1, 'Name is required'),
  description: z.string().optional(),
  status: z.enum(['PLANNED', 'ACTIVE', 'ON_HOLD', 'COMPLETED']),
  priority: z.enum(['LOW', 'MEDIUM', 'HIGH', 'CRITICAL']),
  startDate: z.string().optional(),
  dueDate: z.string().optional(),
  progress: z.number().min(0).max(100),
});
type FormValues = z.infer<typeof schema>;

const STATUS_OPTIONS: FormValues['status'][] = ['PLANNED', 'ACTIVE', 'ON_HOLD', 'COMPLETED'];

interface ProjectDetailModalProps {
  projectId: string | null;
  onClose: () => void;
}

export function ProjectDetailModal({ projectId, onClose }: ProjectDetailModalProps) {
  const queryClient = useQueryClient();
  const user = useAuthStore((s) => s.user);
  const isManager = user?.role === Role.ADMIN || user?.role === Role.TEAM_LEAD;
  const isAdmin = user?.role === Role.ADMIN;
  const [selectedNewMember, setSelectedNewMember] = useState('');
  const [memberError, setMemberError] = useState<string | null>(null);
  const [idCopied, setIdCopied] = useState(false);

  const projectQuery = useQuery({
    queryKey: ['projects', projectId],
    queryFn: async () => (await apiClient.get<ProjectDetail>(`/projects/${projectId}`)).data,
    enabled: !!projectId,
  });
  const usersQuery = useQuery({
    queryKey: ['users'],
    queryFn: fetchUsers,
    enabled: !!projectId,
  });

  const { register, handleSubmit, reset, watch, setValue } = useForm<FormValues>({
    resolver: zodResolver(schema),
  });

  useEffect(() => {
    if (projectQuery.data) {
      reset({
        name: projectQuery.data.name,
        description: projectQuery.data.description ?? '',
        status: projectQuery.data.status,
        priority: projectQuery.data.priority,
        startDate: projectQuery.data.startDate ? projectQuery.data.startDate.slice(0, 10) : '',
        dueDate: projectQuery.data.dueDate ? projectQuery.data.dueDate.slice(0, 10) : '',
        progress: projectQuery.data.progress,
      });
    }
  }, [projectQuery.data, reset]);

  const updateMutation = useMutation({
    mutationFn: async (values: FormValues) =>
      (
        await apiClient.patch<Project>(`/projects/${projectId}`, {
          name: values.name,
          description: values.description || undefined,
          status: values.status,
          priority: values.priority,
          startDate: values.startDate ? new Date(values.startDate).toISOString() : undefined,
          dueDate: values.dueDate ? new Date(values.dueDate).toISOString() : undefined,
          progress: values.progress,
        })
      ).data,
    onSuccess: () => {
      queryClient.invalidateQueries({ queryKey: ['projects'] });
    },
  });

  const addMemberMutation = useMutation({
    mutationFn: async (userId: string) =>
      (await apiClient.post<Project>(`/projects/${projectId}/members`, { userId })).data,
    onSuccess: () => {
      queryClient.invalidateQueries({ queryKey: ['projects'] });
      setSelectedNewMember('');
      setMemberError(null);
    },
    onError: (error) => setMemberError(getErrorMessage(error, 'Failed to add member.')),
  });

  const removeMemberMutation = useMutation({
    mutationFn: async (userId: string) =>
      (await apiClient.delete<Project>(`/projects/${projectId}/members/${userId}`)).data,
    onSuccess: () => {
      queryClient.invalidateQueries({ queryKey: ['projects'] });
      setMemberError(null);
    },
    onError: (error) => setMemberError(getErrorMessage(error, 'Failed to remove member.')),
  });

  const projectMembers = useMemo(
    () => projectQuery.data?.members ?? [],
    [projectQuery.data],
  );
  const availableUsers = useMemo(
    () => (usersQuery.data ?? []).filter((u) => !projectMembers.some((m) => m.user.id === u.id)),
    [usersQuery.data, projectMembers],
  );

  if (!projectId) return null;

  const teamMembers = projectQuery.data?.team?.members ?? [];
  const canManageMembers =
    isAdmin ||
    user?.id === projectQuery.data?.ownerId ||
    (user?.role === Role.TEAM_LEAD && projectQuery.data?.team?.leadId === user?.id);

  return (
    <Modal open={!!projectId} onClose={onClose} title="Project details" maxWidth="max-w-2xl">
      {projectQuery.isLoading && (
        <div className="flex items-center gap-2 text-sm text-slate-500">
          <Loader2 className="h-4 w-4 animate-spin" /> Loading...
        </div>
      )}
      {projectQuery.isError && <p className="text-sm text-red-600">Couldn&apos;t load this project.</p>}
      {projectQuery.data && (
        <div className="flex flex-col gap-6">
          <div className="flex items-center gap-2 text-xs text-slate-500">
            <span className="font-medium">Project ID</span>
            <code className="rounded bg-slate-100 px-1.5 py-0.5 font-mono text-slate-700">
              {projectQuery.data.id}
            </code>
            <button
              type="button"
              onClick={async () => {
                const ok = await copyToClipboard(projectQuery.data!.id);
                if (ok) {
                  setIdCopied(true);
                  setTimeout(() => setIdCopied(false), 1500);
                }
              }}
              className="rounded p-1 text-slate-400 hover:bg-slate-100 hover:text-slate-700"
              aria-label="Copy project ID"
              title="Copy project ID — e.g. for TEAMPULSE_PROJECT_ID"
            >
              {idCopied ? <Check className="h-3.5 w-3.5 text-green-600" /> : <Copy className="h-3.5 w-3.5" />}
            </button>
          </div>
          <form onSubmit={handleSubmit((v) => updateMutation.mutate(v))} className="flex flex-col gap-3">
            <div>
              <label className="mb-1 block text-xs font-medium text-slate-600">Name</label>
              <input
                {...register('name')}
                className="w-full rounded-md border border-slate-200 px-3 py-1.5 text-sm"
              />
            </div>
            <div>
              <label className="mb-1 block text-xs font-medium text-slate-600">Description</label>
              <MarkdownInput
                value={watch('description') ?? ''}
                onChange={(v) => setValue('description', v, { shouldDirty: true })}
                rows={8}
                enableScreenshotUpload
              />
            </div>
            <div className="grid grid-cols-2 gap-3">
              <div>
                <label className="mb-1 block text-xs font-medium text-slate-600">Status</label>
                <select
                  {...register('status')}
                  className="w-full rounded-md border border-slate-200 px-3 py-1.5 text-sm"
                >
                  {STATUS_OPTIONS.map((s) => (
                    <option key={s} value={s}>
                      {s}
                    </option>
                  ))}
                </select>
              </div>
              <div>
                <label className="mb-1 block text-xs font-medium text-slate-600">Priority</label>
                <select
                  {...register('priority')}
                  className="w-full rounded-md border border-slate-200 px-3 py-1.5 text-sm"
                >
                  {PRIORITY_ORDER.map((p) => (
                    <option key={p} value={p}>
                      {p}
                    </option>
                  ))}
                </select>
              </div>
              <div>
                <label className="mb-1 block text-xs font-medium text-slate-600">Start date</label>
                <input
                  type="date"
                  {...register('startDate')}
                  className="w-full rounded-md border border-slate-200 px-3 py-1.5 text-sm"
                />
              </div>
              <div>
                <label className="mb-1 block text-xs font-medium text-slate-600">Due date</label>
                <input
                  type="date"
                  {...register('dueDate')}
                  className="w-full rounded-md border border-slate-200 px-3 py-1.5 text-sm"
                />
              </div>
              <div className="col-span-2">
                <label className="mb-1 block text-xs font-medium text-slate-600">Progress (%)</label>
                <input
                  type="number"
                  min={0}
                  max={100}
                  {...register('progress', { valueAsNumber: true })}
                  className="w-full rounded-md border border-slate-200 px-3 py-1.5 text-sm"
                />
              </div>
            </div>
            <div className="flex justify-end">
              <button
                type="submit"
                disabled={updateMutation.isPending}
                className="rounded-md bg-slate-900 px-4 py-1.5 text-sm font-medium text-white hover:bg-slate-800 disabled:opacity-50"
              >
                {updateMutation.isPending ? 'Saving...' : 'Save changes'}
              </button>
            </div>
            {updateMutation.isError && <p className="text-sm text-red-600">Failed to save changes.</p>}
          </form>

          <div>
            <div className="mb-2 flex items-center justify-between">
              <h3 className="text-xs font-semibold uppercase tracking-wide text-slate-500">Task breakdown</h3>
              <Link
                href={`/tasks?projectId=${projectId}`}
                className="flex items-center gap-1 text-xs font-medium text-slate-600 hover:text-slate-900"
              >
                View tasks
                <ArrowRight className="h-3 w-3" />
              </Link>
            </div>
            <div className="grid grid-cols-3 gap-2 sm:grid-cols-4">
              {STATUS_ORDER.map((status) => (
                <div key={status} className="rounded-md border border-slate-200 px-2 py-2 text-center">
                  <p className="text-lg font-semibold text-slate-900">
                    {projectQuery.data?.taskCounts?.[status] ?? 0}
                  </p>
                  <p className="text-[10px] text-slate-500">{STATUS_LABELS[status]}</p>
                </div>
              ))}
            </div>
          </div>

          {isManager && projectId && <ProjectHealthPanel projectId={projectId} />}
          {isManager && projectId && <ProjectHealthTrend projectId={projectId} />}

          <div>
            <h3 className="mb-2 text-xs font-semibold uppercase tracking-wide text-slate-500">Owner</h3>
            <p className="text-sm text-slate-700">{projectQuery.data.owner?.name ?? 'Unassigned'}</p>
          </div>

          {teamMembers.length > 0 && (
            <div>
              <h3 className="mb-2 text-xs font-semibold uppercase tracking-wide text-slate-500">Team</h3>
              <div className="flex flex-wrap gap-2">
                {teamMembers.map((m) => (
                  <span key={m.user.id} className="rounded-full bg-slate-100 px-2 py-1 text-xs text-slate-600">
                    {m.user.name}
                  </span>
                ))}
              </div>
            </div>
          )}

          <div>
            <h3 className="mb-2 text-xs font-semibold uppercase tracking-wide text-slate-500">
              Project members ({projectMembers.length})
            </h3>
            {memberError && (
              <div className="mb-2 rounded-md border border-red-200 bg-red-50 px-3 py-2 text-sm text-red-700">
                {memberError}
              </div>
            )}
            <ul className="divide-y divide-slate-100 rounded-md border border-slate-200">
              {projectMembers.map((m) => (
                <li key={m.user.id} className="flex items-center justify-between px-3 py-2">
                  <div>
                    <p className="text-sm font-medium text-slate-900">{m.user.name}</p>
                    <p className="text-xs text-slate-500">{m.user.role}</p>
                  </div>
                  {canManageMembers && (
                    <button
                      type="button"
                      onClick={() => removeMemberMutation.mutate(m.user.id)}
                      disabled={removeMemberMutation.isPending}
                      className="rounded-md p-1.5 text-slate-400 hover:bg-red-50 hover:text-red-600 disabled:opacity-50"
                      aria-label={`Remove ${m.user.name}`}
                    >
                      <UserMinus className="h-4 w-4" />
                    </button>
                  )}
                </li>
              ))}
              {projectMembers.length === 0 && (
                <li className="px-3 py-4 text-center text-sm text-slate-400">No project members yet</li>
              )}
            </ul>

            {canManageMembers && (
              <div className="mt-3 flex gap-2">
                <select
                  value={selectedNewMember}
                  onChange={(e) => setSelectedNewMember(e.target.value)}
                  className="flex-1 rounded-md border border-slate-200 px-3 py-1.5 text-sm"
                >
                  <option value="">Select a user to add...</option>
                  {availableUsers.map((u) => (
                    <option key={u.id} value={u.id}>
                      {u.name}
                    </option>
                  ))}
                </select>
                <button
                  type="button"
                  onClick={() => selectedNewMember && addMemberMutation.mutate(selectedNewMember)}
                  disabled={!selectedNewMember || addMemberMutation.isPending}
                  className="flex items-center gap-1 rounded-md bg-slate-900 px-3 py-1.5 text-sm font-medium text-white hover:bg-slate-800 disabled:opacity-50"
                >
                  <UserPlus className="h-4 w-4" />
                  Add
                </button>
              </div>
            )}
          </div>
        </div>
      )}
    </Modal>
  );
}
