'use client';

import { useMemo, useState } from 'react';
import { useForm } from 'react-hook-form';
import { zodResolver } from '@hookform/resolvers/zod';
import { z } from 'zod';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { Trash2, UserMinus, UserPlus } from 'lucide-react';
import { Modal } from '@/components/teams/modal';
import { Avatar } from '@/components/teams/avatar';
import {
  fetchTeam,
  updateTeam,
  addTeamMember,
  removeTeamMember,
  deleteTeam,
} from '@/lib/teams-api';
import { fetchUsers } from '@/lib/users-api';
import { getErrorMessage } from '@/lib/error';
import { useAuthStore } from '@/store/auth-store';
import { Role } from '@/lib/types';

const editSchema = z.object({
  name: z.string().min(1, 'Team name is required'),
  description: z.string().optional(),
  leadId: z.string().optional(),
});
type EditValues = z.infer<typeof editSchema>;

interface TeamDetailModalProps {
  teamId: string;
  onClose: () => void;
}

export function TeamDetailModal({ teamId, onClose }: TeamDetailModalProps) {
  const currentUser = useAuthStore((s) => s.user);
  const queryClient = useQueryClient();
  const [formError, setFormError] = useState<string | null>(null);
  const [memberError, setMemberError] = useState<string | null>(null);
  const [selectedNewMember, setSelectedNewMember] = useState('');
  const [confirmingDelete, setConfirmingDelete] = useState(false);
  const [deleteError, setDeleteError] = useState<string | null>(null);

  const teamQuery = useQuery({
    queryKey: ['teams', teamId],
    queryFn: () => fetchTeam(teamId),
  });

  const usersQuery = useQuery({ queryKey: ['users'], queryFn: fetchUsers });

  const team = teamQuery.data;
  const canEdit =
    !!currentUser && (currentUser.role === Role.ADMIN || team?.leadId === currentUser.id);
  // Deleting a whole team is admin-only, unlike editing it, which leads can do.
  const canDelete = currentUser?.role === Role.ADMIN;

  const form = useForm<EditValues>({
    resolver: zodResolver(editSchema),
    values: team
      ? { name: team.name, description: team.description ?? '', leadId: team.leadId ?? '' }
      : undefined,
  });

  const updateMutation = useMutation({
    mutationFn: (values: EditValues) =>
      updateTeam(teamId, {
        name: values.name,
        description: values.description ? values.description : undefined,
        leadId: values.leadId ? values.leadId : undefined,
      }),
    onSuccess: (updated) => {
      queryClient.invalidateQueries({ queryKey: ['teams'] });
      queryClient.setQueryData(['teams', teamId], updated);
    },
    onError: (error) => setFormError(getErrorMessage(error, 'Failed to update team.')),
  });

  const addMemberMutation = useMutation({
    mutationFn: (userId: string) => addTeamMember(teamId, userId),
    onSuccess: (updated) => {
      queryClient.invalidateQueries({ queryKey: ['teams'] });
      queryClient.setQueryData(['teams', teamId], updated);
      setSelectedNewMember('');
      setMemberError(null);
    },
    onError: (error) => setMemberError(getErrorMessage(error, 'Failed to add member.')),
  });

  const removeMemberMutation = useMutation({
    mutationFn: (userId: string) => removeTeamMember(teamId, userId),
    onSuccess: (updated) => {
      queryClient.invalidateQueries({ queryKey: ['teams'] });
      queryClient.setQueryData(['teams', teamId], updated);
      setMemberError(null);
    },
    onError: (error) => setMemberError(getErrorMessage(error, 'Failed to remove member.')),
  });

  const deleteMutation = useMutation({
    mutationFn: () => deleteTeam(teamId),
    onSuccess: () => {
      queryClient.removeQueries({ queryKey: ['teams', teamId] });
      queryClient.invalidateQueries({ queryKey: ['teams'] });
      // Projects and tasks lose their team assignment server-side.
      queryClient.invalidateQueries({ queryKey: ['projects'] });
      queryClient.invalidateQueries({ queryKey: ['tasks'] });
      onClose();
    },
    onError: (error) => setDeleteError(getErrorMessage(error, 'Failed to delete team.')),
  });

  const onSubmit = form.handleSubmit((values) => {
    setFormError(null);
    updateMutation.mutate(values);
  });

  const availableUsers = useMemo(() => {
    if (!usersQuery.data || !team) return [];
    const memberIds = new Set((team.members ?? []).map((m) => m.user.id));
    return usersQuery.data.filter((u) => !memberIds.has(u.id));
  }, [usersQuery.data, team]);

  return (
    <Modal title={team ? team.name : 'Team'} onClose={onClose} widthClassName="max-w-xl">
      {teamQuery.isLoading && <p className="text-sm text-slate-500">Loading...</p>}
      {teamQuery.isError && (
        <p className="text-sm text-red-600">
          {getErrorMessage(teamQuery.error, 'Failed to load team.')}
        </p>
      )}
      {team && (
        <div className="space-y-6">
          <form onSubmit={onSubmit} className="space-y-4" noValidate>
            {formError && (
              <div className="rounded-md border border-red-200 bg-red-50 px-3 py-2 text-sm text-red-700">
                {formError}
              </div>
            )}
            <div>
              <label className="mb-1 block text-sm font-medium text-slate-700">Name</label>
              {canEdit ? (
                <input
                  className="w-full rounded-md border border-slate-300 px-3 py-2 text-sm text-slate-900 focus:border-slate-500 focus:outline-none focus:ring-1 focus:ring-slate-500"
                  {...form.register('name')}
                />
              ) : (
                <p className="text-sm text-slate-900">{team.name}</p>
              )}
              {form.formState.errors.name && (
                <p className="mt-1 text-xs text-red-600">{form.formState.errors.name.message}</p>
              )}
            </div>
            <div>
              <label className="mb-1 block text-sm font-medium text-slate-700">Description</label>
              {canEdit ? (
                <textarea
                  rows={3}
                  className="w-full rounded-md border border-slate-300 px-3 py-2 text-sm text-slate-900 focus:border-slate-500 focus:outline-none focus:ring-1 focus:ring-slate-500"
                  {...form.register('description')}
                />
              ) : (
                <p className="text-sm text-slate-600">{team.description || 'No description'}</p>
              )}
            </div>
            <div>
              <label className="mb-1 block text-sm font-medium text-slate-700">Team Lead</label>
              {canEdit ? (
                <select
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
              ) : (
                <p className="text-sm text-slate-600">
                  {team.lead ? team.lead.name : 'No lead assigned'}
                </p>
              )}
            </div>
            {canEdit && (
              <div className="flex justify-end">
                <button
                  type="submit"
                  disabled={updateMutation.isPending || !form.formState.isDirty}
                  className="rounded-md bg-slate-900 px-3 py-2 text-sm font-medium text-white transition-colors hover:bg-slate-800 disabled:cursor-not-allowed disabled:opacity-60"
                >
                  {updateMutation.isPending ? 'Saving...' : 'Save Changes'}
                </button>
              </div>
            )}
          </form>

          <div>
            <h3 className="mb-2 text-sm font-semibold text-slate-900">
              Members ({team.members?.length ?? 0})
            </h3>
            {memberError && (
              <div className="mb-2 rounded-md border border-red-200 bg-red-50 px-3 py-2 text-sm text-red-700">
                {memberError}
              </div>
            )}
            <ul className="divide-y divide-slate-100 rounded-md border border-slate-200">
              {(team.members ?? []).map(({ user: member }) => (
                <li key={member.id} className="flex items-center justify-between px-3 py-2">
                  <div className="flex items-center gap-2">
                    <Avatar name={member.name} avatarUrl={member.avatarUrl} className="h-7 w-7 text-xs" />
                    <div>
                      <p className="text-sm font-medium text-slate-900">{member.name}</p>
                      <p className="text-xs text-slate-500">{member.role}</p>
                    </div>
                  </div>
                  {canEdit && (
                    <button
                      type="button"
                      onClick={() => removeMemberMutation.mutate(member.id)}
                      disabled={removeMemberMutation.isPending}
                      className="rounded-md p-1.5 text-slate-400 transition-colors hover:bg-red-50 hover:text-red-600 disabled:opacity-50"
                      aria-label={`Remove ${member.name}`}
                    >
                      <UserMinus className="h-4 w-4" />
                    </button>
                  )}
                </li>
              ))}
              {(team.members ?? []).length === 0 && (
                <li className="px-3 py-4 text-center text-sm text-slate-400">No members yet</li>
              )}
            </ul>

            {canEdit && (
              <div className="mt-3 flex gap-2">
                <select
                  value={selectedNewMember}
                  onChange={(event) => setSelectedNewMember(event.target.value)}
                  className="flex-1 rounded-md border border-slate-300 px-3 py-2 text-sm text-slate-900 focus:border-slate-500 focus:outline-none focus:ring-1 focus:ring-slate-500"
                >
                  <option value="">Select a user to add...</option>
                  {availableUsers.map((u) => (
                    <option key={u.id} value={u.id}>
                      {u.name} ({u.role})
                    </option>
                  ))}
                </select>
                <button
                  type="button"
                  onClick={() => selectedNewMember && addMemberMutation.mutate(selectedNewMember)}
                  disabled={!selectedNewMember || addMemberMutation.isPending}
                  className="flex items-center gap-1 rounded-md bg-slate-900 px-3 py-2 text-sm font-medium text-white transition-colors hover:bg-slate-800 disabled:cursor-not-allowed disabled:opacity-60"
                >
                  <UserPlus className="h-4 w-4" />
                  Add
                </button>
              </div>
            )}
          </div>

          {canDelete && (
            <div className="rounded-md border border-red-200 bg-red-50/50 p-3">
              <h3 className="text-sm font-semibold text-slate-900">Delete team</h3>
              <p className="mt-1 text-xs text-slate-600">
                Removes this team only. Member accounts are kept, and their projects and
                tasks stay — they just lose this team assignment.
              </p>
              {deleteError && (
                <div className="mt-2 rounded-md border border-red-200 bg-red-50 px-3 py-2 text-sm text-red-700">
                  {deleteError}
                </div>
              )}
              {confirmingDelete ? (
                <div className="mt-3 flex items-center gap-2">
                  <button
                    type="button"
                    onClick={() => {
                      setDeleteError(null);
                      deleteMutation.mutate();
                    }}
                    disabled={deleteMutation.isPending}
                    className="rounded-md bg-red-600 px-3 py-2 text-sm font-medium text-white transition-colors hover:bg-red-700 disabled:cursor-not-allowed disabled:opacity-60"
                  >
                    {deleteMutation.isPending ? 'Deleting...' : `Yes, delete ${team.name}`}
                  </button>
                  <button
                    type="button"
                    onClick={() => setConfirmingDelete(false)}
                    disabled={deleteMutation.isPending}
                    className="rounded-md border border-slate-300 bg-white px-3 py-2 text-sm font-medium text-slate-700 transition-colors hover:bg-slate-50 disabled:opacity-60"
                  >
                    Cancel
                  </button>
                </div>
              ) : (
                <button
                  type="button"
                  onClick={() => setConfirmingDelete(true)}
                  className="mt-3 flex items-center gap-1.5 rounded-md border border-red-300 bg-white px-3 py-2 text-sm font-medium text-red-600 transition-colors hover:bg-red-50"
                >
                  <Trash2 className="h-4 w-4" />
                  Delete team
                </button>
              )}
            </div>
          )}
        </div>
      )}
    </Modal>
  );
}
