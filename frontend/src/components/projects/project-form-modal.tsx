'use client';

import { useForm } from 'react-hook-form';
import { zodResolver } from '@hookform/resolvers/zod';
import { z } from 'zod';
import { useMutation, useQueryClient } from '@tanstack/react-query';
import { apiClient } from '@/lib/api-client';
import { Project } from '@/lib/types';
import { PRIORITY_ORDER } from '@/lib/task-ui';
import { Modal } from '@/components/ui/modal';
import { MarkdownInput } from '@/components/shared/markdown-input';

const schema = z.object({
  name: z.string().min(1, 'Name is required'),
  description: z.string().optional(),
  status: z.enum(['PLANNED', 'ACTIVE', 'ON_HOLD', 'COMPLETED']),
  priority: z.enum(['LOW', 'MEDIUM', 'HIGH', 'CRITICAL']),
  startDate: z.string().optional(),
  dueDate: z.string().optional(),
});
type FormValues = z.infer<typeof schema>;

const DEFAULT_VALUES: FormValues = {
  name: '',
  description: '',
  status: 'PLANNED',
  priority: 'MEDIUM',
  startDate: '',
  dueDate: '',
};

const STATUS_OPTIONS: FormValues['status'][] = ['PLANNED', 'ACTIVE', 'ON_HOLD', 'COMPLETED'];

interface ProjectFormModalProps {
  open: boolean;
  onClose: () => void;
}

export function ProjectFormModal({ open, onClose }: ProjectFormModalProps) {
  const queryClient = useQueryClient();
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

  const createMutation = useMutation({
    mutationFn: async (values: FormValues) =>
      (
        await apiClient.post<Project>('/projects', {
          name: values.name,
          description: values.description || undefined,
          status: values.status,
          priority: values.priority,
          startDate: values.startDate ? new Date(values.startDate).toISOString() : undefined,
          dueDate: values.dueDate ? new Date(values.dueDate).toISOString() : undefined,
        })
      ).data,
    onSuccess: () => {
      queryClient.invalidateQueries({ queryKey: ['projects'] });
      handleClose();
    },
  });

  const handleClose = () => {
    reset(DEFAULT_VALUES);
    onClose();
  };

  return (
    <Modal open={open} onClose={handleClose} title="New project">
      <form onSubmit={handleSubmit((v) => createMutation.mutate(v))} className="flex flex-col gap-3">
        <div>
          <label className="mb-1 block text-xs font-medium text-slate-600">Name</label>
          <input
            {...register('name')}
            autoFocus
            className="w-full rounded-md border border-slate-200 px-3 py-1.5 text-sm"
          />
          {errors.name && <p className="mt-1 text-xs text-red-600">{errors.name.message}</p>}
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
        </div>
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
            {createMutation.isPending ? 'Creating...' : 'Create project'}
          </button>
        </div>
        {createMutation.isError && <p className="text-sm text-red-600">Failed to create project.</p>}
      </form>
    </Modal>
  );
}
