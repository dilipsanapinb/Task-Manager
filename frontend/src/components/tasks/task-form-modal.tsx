'use client';

import { useEffect, useState } from 'react';
import { useForm } from 'react-hook-form';
import { zodResolver } from '@hookform/resolvers/zod';
import { z } from 'zod';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { apiClient } from '@/lib/api-client';
import { Project, Role, Task, Team, User } from '@/lib/types';
import { useAuthStore } from '@/store/auth-store';
import { PRIORITY_ORDER, SEVERITY_LABELS, SEVERITY_ORDER, TYPE_LABELS, TYPE_ORDER } from '@/lib/task-ui';
import { Modal } from '@/components/ui/modal';
import { MarkdownInput } from '@/components/shared/markdown-input';
import { SimilarBugsPanel } from '@/components/tasks/similar-bugs-panel';
import { AssigneeSuggestionPanel } from '@/components/tasks/assignee-suggestion-panel';
import { X } from 'lucide-react';

const schema = z
  .object({
    title: z.string().min(1, 'Title is required'),
    description: z.string().optional(),
    projectId: z.string().optional(),
    teamId: z.string().optional(),
    managerId: z.string().min(1, 'Manager is required'),
    priority: z.enum(['LOW', 'MEDIUM', 'HIGH', 'CRITICAL']),
    type: z.enum(['TASK', 'FEATURE', 'BUG', 'CHANGE']),
    severity: z.enum(['SEV1', 'SEV2', 'SEV3', 'SEV4']).optional(),
    startDate: z.string().optional(),
    dueDate: z.string().optional(),
  })
  .refine((v) => !v.startDate || !v.dueDate || v.startDate <= v.dueDate, {
    message: 'Start date must be on or before the due date',
    path: ['dueDate'],
  });
type FormValues = z.infer<typeof schema>;

const DEFAULT_VALUES: FormValues = {
  title: '',
  description: '',
  projectId: '',
  teamId: '',
  managerId: '',
  priority: 'MEDIUM',
  type: 'TASK',
  severity: undefined,
  startDate: '',
  dueDate: '',
};

interface TaskFormModalProps {
  open: boolean;
  onClose: () => void;
  /** When set, creates a subtask under this task instead of a top-level task. */
  parentTask?: { id: string; title: string; projectId: string | null } | null;
}

export function TaskFormModal({ open, onClose, parentTask }: TaskFormModalProps) {
  const queryClient = useQueryClient();
  const user = useAuthStore((s) => s.user);
  const canFileChange = user?.role === Role.REVIEWER || user?.role === Role.ADMIN;
  const [tags, setTags] = useState<string[]>([]);
  const [tagInput, setTagInput] = useState('');
  const [isChangeRequest, setIsChangeRequest] = useState(false);
  const [assigneeIds, setAssigneeIds] = useState<string[]>([]);

  const usersQuery = useQuery({
    queryKey: ['users'],
    queryFn: async () => (await apiClient.get<User[]>('/users')).data,
    enabled: open,
  });
  const projectsQuery = useQuery({
    queryKey: ['projects'],
    queryFn: async () => (await apiClient.get<Project[]>('/projects')).data,
    enabled: open,
  });
  const teamsQuery = useQuery({
    queryKey: ['teams'],
    queryFn: async () => (await apiClient.get<Team[]>('/teams')).data,
    enabled: open,
  });

  const {
    register,
    handleSubmit,
    reset,
    watch,
    setValue,
    formState: { errors },
  } = useForm<FormValues>({
    resolver: zodResolver(schema),
    defaultValues: DEFAULT_VALUES,
  });

  // Default the manager to whoever's creating the task — the most common
  // case (you own what you file) — while leaving it a normal editable
  // field for delegating up front.
  useEffect(() => {
    if (open && user?.id) {
      setValue('managerId', user.id);
    }
  }, [open, user?.id, setValue]);

  const createMutation = useMutation({
    mutationFn: async (values: FormValues) =>
      (
        await apiClient.post<Task>('/tasks', {
          title: values.title,
          description: values.description || undefined,
          projectId: values.projectId || undefined,
          teamId: values.teamId || undefined,
          assigneeIds: isChangeRequest ? undefined : assigneeIds,
          managerId: values.managerId,
          parentTaskId: parentTask?.id,
          priority: values.priority,
          type: values.type,
          severity: values.type === 'BUG' ? values.severity || undefined : undefined,
          startDate: values.startDate ? new Date(values.startDate).toISOString() : undefined,
          dueDate: values.dueDate ? new Date(values.dueDate).toISOString() : undefined,
          tags: tags.length > 0 ? tags : undefined,
          isChangeRequest: isChangeRequest || undefined,
        })
      ).data,
    onSuccess: () => {
      queryClient.invalidateQueries({ queryKey: ['tasks'] });
      queryClient.invalidateQueries({ queryKey: ['dashboard'] });
      handleClose();
    },
  });

  const handleClose = () => {
    reset(DEFAULT_VALUES);
    setTags([]);
    setTagInput('');
    setIsChangeRequest(false);
    setAssigneeIds([]);
    onClose();
  };

  const addTag = () => {
    const t = tagInput.trim();
    if (t && !tags.includes(t)) setTags([...tags, t]);
    setTagInput('');
  };

  const watchedType = watch('type');
  const isBug = watchedType === 'BUG';

  return (
    <Modal
      open={open}
      onClose={handleClose}
      title={parentTask ? 'New subtask' : 'New task'}
      size="full"
    >
      <form onSubmit={handleSubmit((v) => createMutation.mutate(v))} className="flex flex-col gap-3">
        <div>
          <label className="mb-1 block text-xs font-medium text-slate-600">Title</label>
          <input
            {...register('title')}
            autoFocus
            className="w-full rounded-md border border-slate-200 px-3 py-1.5 text-sm"
          />
          {errors.title && <p className="mt-1 text-xs text-red-600">{errors.title.message}</p>}
        </div>
        <div>
          <label className="mb-1 block text-xs font-medium text-slate-600">Description</label>
          <MarkdownInput
            value={watch('description') ?? ''}
            onChange={(v) => setValue('description', v, { shouldDirty: true })}
            rows={14}
            enableScreenshotUpload
          />
        </div>
        {isBug && (
          <SimilarBugsPanel title={watch('title') ?? ''} description={watch('description') ?? ''} />
        )}
        <div className="grid grid-cols-2 gap-3">
          {parentTask ? (
            <div className="col-span-2 rounded-md border border-slate-200 bg-slate-50 px-3 py-1.5 text-xs text-slate-500">
              Subtask of <span className="font-medium text-slate-700">{parentTask.title}</span>
            </div>
          ) : (
            <div>
              <label className="mb-1 block text-xs font-medium text-slate-600">Project</label>
              <select
                {...register('projectId')}
                className="w-full rounded-md border border-slate-200 px-3 py-1.5 text-sm"
              >
                <option value="">No project</option>
                {projectsQuery.data?.map((p) => (
                  <option key={p.id} value={p.id}>
                    {p.name}
                  </option>
                ))}
              </select>
            </div>
          )}
          <div>
            <label className="mb-1 block text-xs font-medium text-slate-600">Assignees</label>
            {isChangeRequest ? (
              <p className="rounded-md border border-slate-200 bg-slate-50 px-3 py-1.5 text-xs text-slate-500">
                Unassigned (assign after approval)
              </p>
            ) : (
              <div className="max-h-32 overflow-y-auto rounded-md border border-slate-200 p-2">
                {usersQuery.data?.map((u) => (
                  <label key={u.id} className="flex items-center gap-2 py-0.5 text-sm">
                    <input
                      type="checkbox"
                      checked={assigneeIds.includes(u.id)}
                      onChange={(e) =>
                        setAssigneeIds((prev) =>
                          e.target.checked
                            ? [...prev, u.id]
                            : prev.filter((id) => id !== u.id),
                        )
                      }
                      className="h-3.5 w-3.5 rounded border-slate-300"
                    />
                    {u.name}
                  </label>
                ))}
              </div>
            )}
          </div>
          <div>
            <label className="mb-1 block text-xs font-medium text-slate-600">Team</label>
            <select
              {...register('teamId')}
              className="w-full rounded-md border border-slate-200 px-3 py-1.5 text-sm"
            >
              <option value="">No team</option>
              {teamsQuery.data?.map((t) => (
                <option key={t.id} value={t.id}>
                  {t.name}
                </option>
              ))}
            </select>
            <p className="mt-1 text-[11px] text-slate-400">
              Every member of this team will be able to see the task, in addition to any individual
              assignees above.
            </p>
          </div>
          <div>
            <label className="mb-1 block text-xs font-medium text-slate-600">Manager</label>
            <select
              {...register('managerId')}
              className="w-full rounded-md border border-slate-200 px-3 py-1.5 text-sm"
            >
              {usersQuery.data?.map((u) => (
                <option key={u.id} value={u.id}>
                  {u.name}
                </option>
              ))}
            </select>
            {errors.managerId && (
              <p className="mt-1 text-xs text-red-600">{errors.managerId.message}</p>
            )}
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
            <label className="mb-1 block text-xs font-medium text-slate-600">Type</label>
            <select
              {...register('type')}
              disabled={isChangeRequest}
              className="w-full rounded-md border border-slate-200 px-3 py-1.5 text-sm disabled:bg-slate-100 disabled:text-slate-400"
            >
              {TYPE_ORDER.map((t) => (
                <option key={t} value={t}>
                  {TYPE_LABELS[t]}
                </option>
              ))}
            </select>
          </div>
          {isBug && (
            <div>
              <label className="mb-1 block text-xs font-medium text-slate-600">Severity</label>
              <select
                {...register('severity')}
                className="w-full rounded-md border border-slate-200 px-3 py-1.5 text-sm"
              >
                <option value="">Not set</option>
                {SEVERITY_ORDER.map((s) => (
                  <option key={s} value={s}>
                    {SEVERITY_LABELS[s]}
                  </option>
                ))}
              </select>
            </div>
          )}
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
            {errors.dueDate && (
              <p className="mt-1 text-xs text-red-600">{errors.dueDate.message}</p>
            )}
          </div>
        </div>
        {!isChangeRequest && (
          <AssigneeSuggestionPanel
            type={watch('type')}
            priority={watch('priority')}
            severity={watch('severity')}
            onSelect={(id) =>
              setAssigneeIds((prev) => (prev.includes(id) ? prev : [...prev, id]))
            }
          />
        )}
        <div>
          <label className="mb-1 block text-xs font-medium text-slate-600">Tags</label>
          <div className="flex flex-wrap items-center gap-2">
            {tags.map((t) => (
              <span
                key={t}
                className="flex items-center gap-1 rounded-full bg-slate-100 px-2 py-1 text-xs text-slate-600"
              >
                {t}
                <button
                  type="button"
                  onClick={() => setTags(tags.filter((x) => x !== t))}
                  className="text-slate-400 hover:text-slate-700"
                >
                  <X className="h-3 w-3" />
                </button>
              </span>
            ))}
            <input
              value={tagInput}
              onChange={(e) => setTagInput(e.target.value)}
              onKeyDown={(e) => {
                if (e.key === 'Enter') {
                  e.preventDefault();
                  addTag();
                }
              }}
              placeholder="Add tag, press Enter"
              className="w-32 rounded-md border border-slate-200 px-2 py-1 text-xs"
            />
          </div>
        </div>
        {canFileChange && !parentTask && (
          <label className="flex items-start gap-2 rounded-md border border-violet-200 bg-violet-50 p-3">
            <input
              type="checkbox"
              checked={isChangeRequest}
              onChange={(e) => setIsChangeRequest(e.target.checked)}
              className="mt-0.5 h-4 w-4 rounded border-slate-300 text-violet-600"
            />
            <span className="text-xs text-slate-700">
              <span className="font-medium">Application change</span> — file a change request that
              needs admin approval before it can be assigned or worked on.
            </span>
          </label>
        )}

        <div className="mt-2 flex justify-end gap-2">
          <button
            type="button"
            onClick={handleClose}
            className="rounded-md px-3 py-1.5 text-sm font-medium text-slate-600 hover:bg-slate-100"
          >
            Cancel
          </button>
          <button
            type="submit"
            disabled={createMutation.isPending}
            className="rounded-md bg-slate-900 px-4 py-1.5 text-sm font-medium text-white hover:bg-slate-800 disabled:opacity-50"
          >
            {createMutation.isPending ? 'Creating...' : 'Create task'}
          </button>
        </div>
        {createMutation.isError && <p className="text-sm text-red-600">Failed to create task.</p>}
      </form>
    </Modal>
  );
}
