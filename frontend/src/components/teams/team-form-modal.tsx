'use client';

import { useState } from 'react';
import { useForm } from 'react-hook-form';
import { zodResolver } from '@hookform/resolvers/zod';
import { z } from 'zod';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { Modal } from '@/components/teams/modal';
import { fetchUsers } from '@/lib/users-api';
import { createTeam } from '@/lib/teams-api';
import { getErrorMessage } from '@/lib/error';

const teamSchema = z.object({
  name: z.string().min(1, 'Team name is required'),
  description: z.string().optional(),
  leadId: z.string().optional(),
});
type TeamFormValues = z.infer<typeof teamSchema>;

interface TeamFormModalProps {
  onClose: () => void;
}

export function TeamFormModal({ onClose }: TeamFormModalProps) {
  const queryClient = useQueryClient();
  const [formError, setFormError] = useState<string | null>(null);

  const usersQuery = useQuery({ queryKey: ['users'], queryFn: fetchUsers });

  const form = useForm<TeamFormValues>({
    resolver: zodResolver(teamSchema),
    defaultValues: { name: '', description: '', leadId: '' },
  });

  const mutation = useMutation({
    mutationFn: (values: TeamFormValues) =>
      createTeam({
        name: values.name,
        description: values.description ? values.description : undefined,
        leadId: values.leadId ? values.leadId : undefined,
      }),
    onSuccess: () => {
      queryClient.invalidateQueries({ queryKey: ['teams'] });
      onClose();
    },
    onError: (error) => setFormError(getErrorMessage(error, 'Failed to create team.')),
  });

  const onSubmit = form.handleSubmit((values) => {
    setFormError(null);
    mutation.mutate(values);
  });

  return (
    <Modal title="New Team" onClose={onClose}>
      <form onSubmit={onSubmit} className="space-y-4" noValidate>
        {formError && (
          <div className="rounded-md border border-red-200 bg-red-50 px-3 py-2 text-sm text-red-700">
            {formError}
          </div>
        )}
        <div>
          <label htmlFor="team-name" className="mb-1 block text-sm font-medium text-slate-700">
            Name
          </label>
          <input
            id="team-name"
            type="text"
            className="w-full rounded-md border border-slate-300 px-3 py-2 text-sm text-slate-900 placeholder:text-slate-400 focus:border-slate-500 focus:outline-none focus:ring-1 focus:ring-slate-500"
            placeholder="e.g. Platform Engineering"
            {...form.register('name')}
          />
          {form.formState.errors.name && (
            <p className="mt-1 text-xs text-red-600">{form.formState.errors.name.message}</p>
          )}
        </div>
        <div>
          <label
            htmlFor="team-description"
            className="mb-1 block text-sm font-medium text-slate-700"
          >
            Description
          </label>
          <textarea
            id="team-description"
            rows={3}
            className="w-full rounded-md border border-slate-300 px-3 py-2 text-sm text-slate-900 placeholder:text-slate-400 focus:border-slate-500 focus:outline-none focus:ring-1 focus:ring-slate-500"
            placeholder="What does this team own?"
            {...form.register('description')}
          />
        </div>
        <div>
          <label htmlFor="team-lead" className="mb-1 block text-sm font-medium text-slate-700">
            Team Lead
          </label>
          <select
            id="team-lead"
            className="w-full rounded-md border border-slate-300 px-3 py-2 text-sm text-slate-900 focus:border-slate-500 focus:outline-none focus:ring-1 focus:ring-slate-500"
            {...form.register('leadId')}
          >
            <option value="">No lead</option>
            {usersQuery.data?.map((u) => (
              <option key={u.id} value={u.id}>
                {u.name} ({u.role})
              </option>
            ))}
          </select>
        </div>
        <div className="flex justify-end gap-2 pt-2">
          <button
            type="button"
            onClick={onClose}
            className="rounded-md px-3 py-2 text-sm font-medium text-slate-600 hover:bg-slate-100"
          >
            Cancel
          </button>
          <button
            type="submit"
            disabled={mutation.isPending}
            className="rounded-md bg-slate-900 px-3 py-2 text-sm font-medium text-white transition-colors hover:bg-slate-800 disabled:cursor-not-allowed disabled:opacity-60"
          >
            {mutation.isPending ? 'Creating...' : 'Create Team'}
          </button>
        </div>
      </form>
    </Modal>
  );
}
