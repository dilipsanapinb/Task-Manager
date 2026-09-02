'use client';

import { useEffect, useState } from 'react';
import { useForm } from 'react-hook-form';
import { zodResolver } from '@hookform/resolvers/zod';
import { z } from 'zod';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { apiClient } from '@/lib/api-client';
import { ChangeApproval, Project, Role, Task, TaskActivity, TaskComment, Team, User } from '@/lib/types';
import { useAuthStore } from '@/store/auth-store';
import { getErrorMessage } from '@/lib/error';
import { Modal } from '@/components/ui/modal';
import { ConfirmDialog } from '@/components/ui/confirm-dialog';
import { MentionText } from '@/components/tasks/mention-text';
import { MarkdownInput } from '@/components/shared/markdown-input';
import { SimilarBugsPanel } from '@/components/tasks/similar-bugs-panel';
import { AssigneeSuggestionPanel } from '@/components/tasks/assignee-suggestion-panel';
import { StatusChangeDialog } from '@/components/tasks/status-change-dialog';
import { TaskFormModal } from '@/components/tasks/task-form-modal';
import {
  PRIORITY_ORDER,
  SEVERITY_LABELS,
  SEVERITY_ORDER,
  STATUS_LABELS,
  STATUS_ORDER,
  TYPE_LABELS,
  TYPE_ORDER,
} from '@/lib/task-ui';
import { formatDistanceToNow, parseISO } from 'date-fns';
import { Loader2, Trash2, X } from 'lucide-react';

const editSchema = z
  .object({
    title: z.string().min(1, 'Title is required'),
    description: z.string().optional(),
    projectId: z.string().optional(),
    teamId: z.string().optional(),
    managerId: z.string().optional(),
    priority: z.enum(['LOW', 'MEDIUM', 'HIGH', 'CRITICAL']),
    type: z.enum(['TASK', 'FEATURE', 'BUG', 'CHANGE']),
    severity: z.enum(['SEV1', 'SEV2', 'SEV3', 'SEV4']).optional(),
    status: z.enum(['BACKLOG', 'TODO', 'IN_PROGRESS', 'BLOCKED', 'REVIEW', 'TESTING', 'DONE']),
    startDate: z.string().optional(),
    dueDate: z.string().optional(),
    blockedReason: z.string().optional(),
  })
  .refine((v) => !v.startDate || !v.dueDate || v.startDate <= v.dueDate, {
    message: 'Start date must be on or before the due date',
    path: ['dueDate'],
  });
type EditFormValues = z.infer<typeof editSchema>;

interface TaskDetailModalProps {
  taskId: string | null;
  onClose: () => void;
  /** Re-targets the modal at another task — used for subtask rows and the parent breadcrumb. */
  onSelectTask?: (id: string) => void;
}

export function TaskDetailModal({ taskId, onClose, onSelectTask }: TaskDetailModalProps) {
  const queryClient = useQueryClient();
  const currentUser = useAuthStore((s) => s.user);
  const isAdmin = currentUser?.role === Role.ADMIN;
  const [commentText, setCommentText] = useState('');
  const [tagText, setTagText] = useState('');
  const [deleteOpen, setDeleteOpen] = useState(false);
  const [pendingSubmit, setPendingSubmit] = useState<EditFormValues | null>(null);
  const [statusChangeReason, setStatusChangeReason] = useState('');
  const [subtaskFormOpen, setSubtaskFormOpen] = useState(false);
  const [assigneeIds, setAssigneeIds] = useState<string[]>([]);

  const taskQuery = useQuery({
    queryKey: ['tasks', taskId],
    queryFn: async () => (await apiClient.get<Task>(`/tasks/${taskId}`)).data,
    enabled: !!taskId,
  });

  const activitiesQuery = useQuery({
    queryKey: ['tasks', taskId, 'activities'],
    queryFn: async () => (await apiClient.get<TaskActivity[]>(`/tasks/${taskId}/activities`)).data,
    enabled: !!taskId,
  });

  const usersQuery = useQuery({
    queryKey: ['users'],
    queryFn: async () => (await apiClient.get<User[]>('/users')).data,
    enabled: !!taskId,
  });

  const projectsQuery = useQuery({
    queryKey: ['projects'],
    queryFn: async () => (await apiClient.get<Project[]>('/projects')).data,
    enabled: !!taskId,
  });
  const teamsQuery = useQuery({
    queryKey: ['teams'],
    queryFn: async () => (await apiClient.get<Team[]>('/teams')).data,
    enabled: !!taskId,
  });

  const {
    register,
    handleSubmit,
    reset,
    watch,
    setValue,
    formState: { errors },
  } = useForm<EditFormValues>({
    resolver: zodResolver(editSchema),
  });

  useEffect(() => {
    if (taskQuery.data) {
      reset({
        title: taskQuery.data.title,
        description: taskQuery.data.description ?? '',
        projectId: taskQuery.data.projectId ?? '',
        teamId: taskQuery.data.teamId ?? '',
        managerId: taskQuery.data.managerId ?? '',
        priority: taskQuery.data.priority,
        type: taskQuery.data.type,
        severity: taskQuery.data.severity ?? undefined,
        status: taskQuery.data.status,
        startDate: taskQuery.data.startDate ? taskQuery.data.startDate.slice(0, 10) : '',
        dueDate: taskQuery.data.dueDate ? taskQuery.data.dueDate.slice(0, 10) : '',
        blockedReason: taskQuery.data.blockedReason ?? '',
      });
      setAssigneeIds(taskQuery.data.assignees.map((a) => a.userId));
    }
  }, [taskQuery.data, reset]);

  const watchedStatus = watch('status');
  const watchedType = watch('type');
  const isBug = watchedType === 'BUG';

  const taskData = taskQuery.data;
  const isPendingChange =
    !!taskData?.isChangeRequest &&
    taskData.approvalStatus === ChangeApproval.PENDING;
  // Matches the backend: only the task's creator, an admin, or a TEAM_LEAD
  // ("Manager") who is already in this task's scope (assigned to it, or
  // set as its manager) can reassign it — change its dates, its assignees,
  // its manager, or its project. A plain assignee can work the task but
  // not redirect it, and being TEAM_LEAD tier alone doesn't unlock every
  // task org-wide — only ones already inside their visibility scope.
  const isManagerInScope =
    currentUser?.role === Role.TEAM_LEAD &&
    (currentUser.id === taskData?.managerId ||
      !!taskData?.assignees.some((a) => a.userId === currentUser.id));
  const canEditOwnershipFields =
    isAdmin || isManagerInScope || currentUser?.id === taskData?.creatorId;
  // Only the parent task's manager (or an admin) can break it into subtasks,
  // and a subtask can't itself gain subtasks (depth capped at 1).
  const canManageSubtasks =
    (isAdmin || currentUser?.id === taskData?.managerId) && !taskData?.parentTaskId;

  const invalidateTask = () => {
    queryClient.invalidateQueries({ queryKey: ['tasks'] });
    queryClient.invalidateQueries({ queryKey: ['dashboard'] });
  };

  const updateMutation = useMutation({
    mutationFn: async (values: EditFormValues & { statusChangeReason?: string }) =>
      (
        await apiClient.patch<Task>(`/tasks/${taskId}`, {
          title: values.title,
          description: values.description || undefined,
          // Disabled for non-privileged users (see canEditOwnershipFields) —
          // must stay `undefined` (omitted) rather than `null` when excluded
          // from `values` by react-hook-form, or an unrelated field edit by
          // an assignee whose visible project list doesn't include this
          // task's project would silently try to clear it and get rejected.
          projectId:
            values.projectId === undefined ? undefined : values.projectId || null,
          teamId: values.teamId === undefined ? undefined : values.teamId || null,
          assigneeIds,
          // Empty string only happens via the placeholder shown for legacy
          // tasks with no manager yet — omit rather than send `null`, since
          // managerId is required and clearing it isn't a supported edit.
          managerId: values.managerId || undefined,
          priority: values.priority,
          type: values.type,
          severity: values.type === 'BUG' ? values.severity || undefined : undefined,
          status: values.status,
          // A disabled date input (no permission to edit dates) is excluded
          // from `values` entirely by react-hook-form — must stay `undefined`
          // (omitted from the request) rather than falling into the `: null`
          // branch below, or a title-only edit by someone without date
          // permission would silently wipe the task's dates.
          startDate:
            values.startDate === undefined
              ? undefined
              : values.startDate
                ? new Date(values.startDate).toISOString()
                : null,
          dueDate:
            values.dueDate === undefined
              ? undefined
              : values.dueDate
                ? new Date(values.dueDate).toISOString()
                : null,
          blockedReason: values.status === 'BLOCKED' ? values.blockedReason || undefined : undefined,
          statusChangeReason: values.statusChangeReason || undefined,
        })
      ).data,
    onSuccess: () => {
      invalidateTask();
      setPendingSubmit(null);
      setStatusChangeReason('');
    },
  });

  const submitEdit = (values: EditFormValues) => {
    const statusChanging = values.status !== taskQuery.data?.status;
    // Moving to BLOCKED already collects a reason via the inline field
    // below — that satisfies the requirement, so only fall back to the
    // dialog if it was left empty.
    const blockedReasonSatisfies =
      values.status === 'BLOCKED' && !!values.blockedReason?.trim();
    if (statusChanging && !blockedReasonSatisfies) {
      setPendingSubmit(values);
      setStatusChangeReason('');
      return;
    }
    updateMutation.mutate(values);
  };

  const deleteMutation = useMutation({
    mutationFn: async () => apiClient.delete(`/tasks/${taskId}`),
    onSuccess: () => {
      invalidateTask();
      onClose();
    },
  });

  const commentMutation = useMutation({
    mutationFn: async (content: string) =>
      (await apiClient.post<TaskComment>(`/tasks/${taskId}/comments`, { content })).data,
    onSuccess: () => {
      setCommentText('');
      queryClient.invalidateQueries({ queryKey: ['tasks', taskId] });
    },
  });

  const addTagMutation = useMutation({
    mutationFn: async (name: string) => (await apiClient.post(`/tasks/${taskId}/tags`, { name })).data,
    onSuccess: () => {
      setTagText('');
      invalidateTask();
    },
  });

  const removeTagMutation = useMutation({
    mutationFn: async (tagId: string) => apiClient.delete(`/tasks/${taskId}/tags/${tagId}`),
    onSuccess: invalidateTask,
  });

  const approveMutation = useMutation({
    mutationFn: async () => (await apiClient.post<Task>(`/tasks/${taskId}/approve`)).data,
    onSuccess: invalidateTask,
  });

  const rejectMutation = useMutation({
    mutationFn: async () => (await apiClient.post<Task>(`/tasks/${taskId}/reject`)).data,
    onSuccess: invalidateTask,
  });

  if (!taskId) return null;

  return (
    <>
      <Modal
        open={!!taskId}
        onClose={onClose}
        title={taskQuery.data ? `Task #${taskQuery.data.sequenceNumber}` : 'Task details'}
        size="full"
      >
      {taskQuery.isLoading && (
        <div className="flex items-center gap-2 text-sm text-slate-500">
          <Loader2 className="h-4 w-4 animate-spin" /> Loading...
        </div>
      )}
      {taskQuery.isError && <p className="text-sm text-red-600">Couldn&apos;t load this task.</p>}
      {taskQuery.data && (
        <div className="flex flex-col gap-6">
          {taskQuery.data.parentTask && (
            <button
              type="button"
              onClick={() => onSelectTask?.(taskQuery.data!.parentTask!.id)}
              className="-mb-2 self-start text-xs text-slate-500 hover:text-slate-700 hover:underline"
            >
              &larr; Subtask of {taskQuery.data.parentTask.title}
            </button>
          )}
          <form onSubmit={handleSubmit(submitEdit)} className="flex flex-col gap-3">
            {taskData?.isChangeRequest && (
              <div
                className={`flex flex-wrap items-center justify-between gap-2 rounded-md border px-3 py-2 text-sm ${
                  taskData.approvalStatus === ChangeApproval.REJECTED
                    ? 'border-red-200 bg-red-50 text-red-700'
                    : taskData.approvalStatus === ChangeApproval.APPROVED
                      ? 'border-green-200 bg-green-50 text-green-700'
                      : 'border-amber-200 bg-amber-50 text-amber-700'
                }`}
              >
                <span className="font-medium">
                  {taskData.approvalStatus === ChangeApproval.APPROVED
                    ? 'Change request — approved'
                    : taskData.approvalStatus === ChangeApproval.REJECTED
                      ? 'Change request — rejected'
                      : 'Change request — awaiting admin approval'}
                </span>
                {isAdmin && taskData.approvalStatus !== ChangeApproval.APPROVED && (
                  <div className="flex gap-1.5">
                    <button
                      type="button"
                      onClick={() => approveMutation.mutate()}
                      disabled={approveMutation.isPending || rejectMutation.isPending}
                      className="rounded-md bg-green-600 px-2.5 py-1 text-xs font-medium text-white hover:bg-green-700 disabled:opacity-50"
                    >
                      Approve
                    </button>
                    {taskData.approvalStatus !== ChangeApproval.REJECTED && (
                      <button
                        type="button"
                        onClick={() => rejectMutation.mutate()}
                        disabled={approveMutation.isPending || rejectMutation.isPending}
                        className="rounded-md bg-red-600 px-2.5 py-1 text-xs font-medium text-white hover:bg-red-700 disabled:opacity-50"
                      >
                        Reject
                      </button>
                    )}
                  </div>
                )}
              </div>
            )}
            <div>
              <label className="mb-1 block text-xs font-medium text-slate-600">Title</label>
              <input
                {...register('title')}
                className="w-full rounded-md border border-slate-200 px-3 py-1.5 text-sm"
              />
            </div>
            <div>
              <label className="mb-1 block text-xs font-medium text-slate-600">Description</label>
              <MarkdownInput
                // Remounts (resetting the edit/preview toggle back to
                // "preview") whenever the viewed task changes (e.g. a
                // subtask link or the parent breadcrumb swaps taskId
                // without closing this modal) or after a successful save
                // (updatedAt changes) — so a save always lands back on the
                // rendered view instead of leaving the raw textarea open.
                key={`${taskQuery.data.id}-${taskQuery.data.updatedAt}`}
                value={watch('description') ?? ''}
                onChange={(v) => setValue('description', v, { shouldDirty: true })}
                rows={6}
                enableScreenshotUpload
                // Computed from the query data directly, not from watch() —
                // watch('description') is still empty on this exact render
                // (the reset() effect below hasn't run yet), but
                // taskQuery.data is already correct here.
                defaultMode={taskQuery.data.description?.trim() ? 'preview' : 'edit'}
              />
            </div>
            {isBug && (
              <SimilarBugsPanel
                title={watch('title') ?? ''}
                description={watch('description') ?? ''}
              />
            )}
            <div className="grid grid-cols-2 gap-3">
              <div>
                <label className="mb-1 block text-xs font-medium text-slate-600">Status</label>
                <select
                  {...register('status')}
                  disabled={isPendingChange}
                  className="w-full rounded-md border border-slate-200 px-3 py-1.5 text-sm disabled:bg-slate-100 disabled:text-slate-400"
                >
                  {STATUS_ORDER.map((s) => (
                    <option key={s} value={s}>
                      {STATUS_LABELS[s]}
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
                <label className="mb-1 block text-xs font-medium text-slate-600">Type</label>
                <select
                  {...register('type')}
                  className="w-full rounded-md border border-slate-200 px-3 py-1.5 text-sm"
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
                <label className="mb-1 block text-xs font-medium text-slate-600">Assignees</label>
                <div
                  className="max-h-32 overflow-y-auto rounded-md border border-slate-200 p-2"
                  title={
                    canEditOwnershipFields
                      ? undefined
                      : "Only this task's creator, a manager, or an admin can reassign it"
                  }
                >
                  {usersQuery.data?.map((u) => (
                    <label key={u.id} className="flex items-center gap-2 py-0.5 text-sm">
                      <input
                        type="checkbox"
                        checked={assigneeIds.includes(u.id)}
                        disabled={isPendingChange || !canEditOwnershipFields}
                        onChange={(e) =>
                          setAssigneeIds((prev) =>
                            e.target.checked
                              ? [...prev, u.id]
                              : prev.filter((id) => id !== u.id),
                          )
                        }
                        className="h-3.5 w-3.5 rounded border-slate-300 disabled:opacity-50"
                      />
                      {u.name}
                    </label>
                  ))}
                </div>
              </div>
              <div>
                <label className="mb-1 block text-xs font-medium text-slate-600">Manager</label>
                <select
                  {...register('managerId', {
                    disabled: isPendingChange || !canEditOwnershipFields,
                  })}
                  title={
                    canEditOwnershipFields
                      ? undefined
                      : "Only this task's creator, a manager, or an admin can change its manager"
                  }
                  className="w-full rounded-md border border-slate-200 px-3 py-1.5 text-sm disabled:bg-slate-100 disabled:text-slate-400"
                >
                  {!taskQuery.data.managerId && <option value="">Select a manager</option>}
                  {usersQuery.data?.map((u) => (
                    <option key={u.id} value={u.id}>
                      {u.name}
                    </option>
                  ))}
                </select>
              </div>
              <div>
                <label className="mb-1 block text-xs font-medium text-slate-600">Project</label>
                <select
                  {...register('projectId', { disabled: !canEditOwnershipFields })}
                  title={
                    canEditOwnershipFields
                      ? undefined
                      : "Only this task's creator, a manager, or an admin can move it to another project"
                  }
                  className="w-full rounded-md border border-slate-200 px-3 py-1.5 text-sm disabled:bg-slate-100 disabled:text-slate-400"
                >
                  <option value="">No project</option>
                  {/* The current project may be outside this user's visible
                      project list (e.g. an assignee who isn't a project
                      member) — list it explicitly so the field still shows
                      the truth instead of falling back to "No project". */}
                  {taskQuery.data.project &&
                    !projectsQuery.data?.some((p) => p.id === taskQuery.data!.project!.id) && (
                      <option value={taskQuery.data.project.id}>
                        {taskQuery.data.project.name}
                      </option>
                    )}
                  {projectsQuery.data?.map((p) => (
                    <option key={p.id} value={p.id}>
                      {p.name}
                    </option>
                  ))}
                </select>
              </div>
              <div>
                <label className="mb-1 block text-xs font-medium text-slate-600">Team</label>
                <select
                  {...register('teamId', { disabled: !canEditOwnershipFields })}
                  title={
                    canEditOwnershipFields
                      ? undefined
                      : "Only this task's creator, a manager, or an admin can change its team assignment"
                  }
                  className="w-full rounded-md border border-slate-200 px-3 py-1.5 text-sm disabled:bg-slate-100 disabled:text-slate-400"
                >
                  <option value="">No team</option>
                  {teamsQuery.data?.map((t) => (
                    <option key={t.id} value={t.id}>
                      {t.name}
                    </option>
                  ))}
                </select>
                <p className="mt-1 text-[11px] text-slate-400">
                  Every member of this team can see the task, in addition to any individual
                  assignees.
                </p>
              </div>
              <div>
                <label className="mb-1 block text-xs font-medium text-slate-600">Start date</label>
                <input
                  type="date"
                  {...register('startDate', { disabled: !canEditOwnershipFields })}
                  title={
                    canEditOwnershipFields
                      ? undefined
                      : "Only this task's creator, a manager, or an admin can change its dates"
                  }
                  className="w-full rounded-md border border-slate-200 px-3 py-1.5 text-sm disabled:bg-slate-100 disabled:text-slate-400"
                />
              </div>
              <div>
                <label className="mb-1 block text-xs font-medium text-slate-600">Due date</label>
                <input
                  type="date"
                  {...register('dueDate', { disabled: !canEditOwnershipFields })}
                  title={
                    canEditOwnershipFields
                      ? undefined
                      : "Only this task's creator, a manager, or an admin can change its dates"
                  }
                  className="w-full rounded-md border border-slate-200 px-3 py-1.5 text-sm disabled:bg-slate-100 disabled:text-slate-400"
                />
                {errors.dueDate && (
                  <p className="mt-1 text-xs text-red-600">{errors.dueDate.message}</p>
                )}
              </div>
              {watchedStatus === 'BLOCKED' && (
                <div>
                  <label className="mb-1 block text-xs font-medium text-slate-600">Blocked reason</label>
                  <input
                    {...register('blockedReason')}
                    className="w-full rounded-md border border-slate-200 px-3 py-1.5 text-sm"
                  />
                </div>
              )}
            </div>
            {!isPendingChange && (
              <AssigneeSuggestionPanel
                type={watchedType}
                priority={watch('priority')}
                severity={watch('severity')}
                onSelect={(id) =>
                  setAssigneeIds((prev) => (prev.includes(id) ? prev : [...prev, id]))
                }
              />
            )}
            <div className="flex items-center justify-between">
              {(currentUser?.role === Role.ADMIN || currentUser?.id === taskQuery.data.creatorId) ? (
                <button
                  type="button"
                  onClick={() => setDeleteOpen(true)}
                  className="flex items-center gap-1 text-sm text-red-600 hover:text-red-700"
                >
                  <Trash2 className="h-4 w-4" /> Delete
                </button>
              ) : (
                <span
                  className="text-xs text-slate-400"
                  title="Only the task's creator or an admin can delete it"
                >
                  Only {taskQuery.data.creator?.name ?? 'the creator'} or an admin can delete this
                  task
                </span>
              )}
              <button
                type="submit"
                disabled={updateMutation.isPending}
                className="rounded-md bg-slate-900 px-4 py-1.5 text-sm font-medium text-white hover:bg-slate-800 disabled:opacity-50"
              >
                {updateMutation.isPending ? 'Saving...' : 'Save changes'}
              </button>
            </div>
            {updateMutation.isError && (
              <p className="text-sm text-red-600">Failed to save changes.</p>
            )}
            {deleteMutation.isError && (
              <p className="text-sm text-red-600">
                {getErrorMessage(deleteMutation.error, 'Failed to delete task.')}
              </p>
            )}
          </form>

          <div>
            <h3 className="mb-2 text-xs font-semibold uppercase tracking-wide text-slate-500">Tags</h3>
            <div className="flex flex-wrap items-center gap-2">
              {taskQuery.data.tags?.map((tag) => (
                <span
                  key={tag.id}
                  className="flex items-center gap-1 rounded-full bg-slate-100 px-2 py-1 text-xs text-slate-600"
                >
                  {tag.name}
                  <button
                    type="button"
                    onClick={() => removeTagMutation.mutate(tag.id)}
                    className="text-slate-400 hover:text-slate-700"
                  >
                    <X className="h-3 w-3" />
                  </button>
                </span>
              ))}
              <form
                onSubmit={(e) => {
                  e.preventDefault();
                  if (tagText.trim()) addTagMutation.mutate(tagText.trim());
                }}
              >
                <input
                  value={tagText}
                  onChange={(e) => setTagText(e.target.value)}
                  placeholder="Add tag, press Enter"
                  className="w-32 rounded-md border border-slate-200 px-2 py-1 text-xs"
                />
              </form>
            </div>
          </div>

          <div>
            <h3 className="mb-2 text-xs font-semibold uppercase tracking-wide text-slate-500">Comments</h3>
            <div className="flex flex-col gap-2">
              {taskQuery.data.comments && taskQuery.data.comments.length > 0 ? (
                taskQuery.data.comments.map((c) => (
                  <div key={c.id} className="rounded-md bg-slate-50 px-3 py-2 text-sm">
                    <div className="mb-0.5 flex items-center justify-between text-xs text-slate-500">
                      <span className="font-medium text-slate-700">{c.user?.name ?? 'Unknown'}</span>
                      <span>{formatDistanceToNow(parseISO(c.createdAt), { addSuffix: true })}</span>
                    </div>
                    <p className="text-slate-700">
                      <MentionText text={c.content} />
                    </p>
                  </div>
                ))
              ) : (
                <p className="text-sm text-slate-400">No comments yet.</p>
              )}
            </div>
            <form
              onSubmit={(e) => {
                e.preventDefault();
                if (commentText.trim()) commentMutation.mutate(commentText.trim());
              }}
              className="mt-2 flex items-center gap-2"
            >
              <input
                value={commentText}
                onChange={(e) => setCommentText(e.target.value)}
                placeholder="Add a comment... use @Name to mention someone"
                className="flex-1 rounded-md border border-slate-200 px-3 py-1.5 text-sm"
              />
              <button
                type="submit"
                disabled={commentMutation.isPending}
                className="rounded-md bg-slate-900 px-3 py-1.5 text-sm font-medium text-white hover:bg-slate-800 disabled:opacity-50"
              >
                Post
              </button>
            </form>
          </div>

          <div>
            <div className="mb-2 flex items-center justify-between">
              <h3 className="text-xs font-semibold uppercase tracking-wide text-slate-500">
                Subtasks
              </h3>
              {canManageSubtasks && (
                <button
                  type="button"
                  onClick={() => setSubtaskFormOpen(true)}
                  className="text-xs font-medium text-slate-600 hover:text-slate-900"
                >
                  + Add subtask
                </button>
              )}
            </div>
            <div className="flex flex-col gap-1.5">
              {taskQuery.data.subtasks && taskQuery.data.subtasks.length > 0 ? (
                taskQuery.data.subtasks.map((st) => (
                  <button
                    key={st.id}
                    type="button"
                    onClick={() => onSelectTask?.(st.id)}
                    className="flex items-center justify-between gap-2 rounded-md border border-slate-200 px-3 py-1.5 text-left text-sm hover:bg-slate-50"
                  >
                    <span className="truncate text-slate-700">{st.title}</span>
                    <span className="flex shrink-0 items-center gap-2 text-xs text-slate-500">
                      {STATUS_LABELS[st.status]}
                      <span className="text-slate-400">
                        {st.assignees.length > 0
                          ? st.assignees.map((a) => a.user.name).join(', ')
                          : 'Unassigned'}
                      </span>
                    </span>
                  </button>
                ))
              ) : (
                <p className="text-sm text-slate-400">No subtasks yet.</p>
              )}
            </div>
          </div>

          <div>
            <h3 className="mb-2 text-xs font-semibold uppercase tracking-wide text-slate-500">Activity</h3>
            <div className="flex flex-col gap-1.5">
              {activitiesQuery.data && activitiesQuery.data.length > 0 ? (
                activitiesQuery.data.map((a) => (
                  <div key={a.id} className="text-xs text-slate-500">
                    <span className="font-medium text-slate-700">
                      {a.user?.name ?? (a.source === 'AI' ? 'AI' : 'System')}
                    </span>{' '}
                    {a.action}
                    {a.field && (
                      <>
                        {' '}
                        &mdash; {a.field}: {a.oldValue ?? '—'} &rarr; {a.newValue ?? '—'}
                      </>
                    )}
                    <span className="ml-1 text-slate-400">
                      ({formatDistanceToNow(parseISO(a.createdAt), { addSuffix: true })})
                    </span>
                    {a.note && (
                      <div className="mt-0.5 text-slate-400">&ldquo;{a.note}&rdquo;</div>
                    )}
                  </div>
                ))
              ) : (
                <p className="text-sm text-slate-400">No activity yet.</p>
              )}
            </div>
          </div>
        </div>
      )}
      </Modal>
      <ConfirmDialog
        open={deleteOpen}
        title="Delete task"
        message="Delete this task? This cannot be undone."
        confirmLabel="Delete"
        danger
        pending={deleteMutation.isPending}
        onConfirm={() => {
          setDeleteOpen(false);
          deleteMutation.mutate();
        }}
        onCancel={() => setDeleteOpen(false)}
      />
      {pendingSubmit && taskQuery.data && (
        <StatusChangeDialog
          open={!!pendingSubmit}
          fromStatus={taskQuery.data.status}
          toStatus={pendingSubmit.status}
          reason={statusChangeReason}
          onReasonChange={setStatusChangeReason}
          pending={updateMutation.isPending}
          error={
            updateMutation.isError
              ? getErrorMessage(updateMutation.error, 'Failed to save changes.')
              : null
          }
          onConfirm={() =>
            updateMutation.mutate({
              ...pendingSubmit,
              // The BLOCKED transition's reason lives in `blockedReason`
              // (same field the inline box above would have filled in) —
              // every other transition uses the generic status-change
              // reason instead.
              ...(pendingSubmit.status === 'BLOCKED'
                ? { blockedReason: statusChangeReason }
                : { statusChangeReason }),
            })
          }
          onCancel={() => {
            setPendingSubmit(null);
            setStatusChangeReason('');
          }}
        />
      )}
      {taskQuery.data && (
        <TaskFormModal
          open={subtaskFormOpen}
          onClose={() => setSubtaskFormOpen(false)}
          parentTask={{
            id: taskQuery.data.id,
            title: taskQuery.data.title,
            projectId: taskQuery.data.projectId,
          }}
        />
      )}
    </>
  );
}
