'use client';

import { useEffect, useState } from 'react';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { ModuleArea, Project, User } from '@/lib/types';
import { fetchUsers } from '@/lib/users-api';
import { createModuleArea, updateModuleArea } from '@/lib/module-areas-api';
import { getErrorMessage } from '@/lib/error';
import { apiClient } from '@/lib/api-client';
import { Modal } from '@/components/ui/modal';
import { Loader2 } from 'lucide-react';

interface ModuleAreaFormModalProps {
  open: boolean;
  onClose: () => void;
  /** Set for edit mode; null for create. */
  editing?: ModuleArea | null;
}

export function ModuleAreaFormModal({ open, onClose, editing }: ModuleAreaFormModalProps) {
  const queryClient = useQueryClient();
  const isEdit = !!editing;

  const [name, setName] = useState('');
  const [description, setDescription] = useState('');
  const [ownerId, setOwnerId] = useState('');
  const [projectId, setProjectId] = useState('');
  const [memberIds, setMemberIds] = useState<string[]>([]);

  const usersQuery = useQuery({ queryKey: ['users'], queryFn: fetchUsers, enabled: open });
  const projectsQuery = useQuery({
    queryKey: ['projects'],
    queryFn: async () => (await apiClient.get<Project[]>('/projects')).data,
    enabled: open,
  });

  useEffect(() => {
    if (open) {
      setName(editing?.name ?? '');
      setDescription(editing?.description ?? '');
      setOwnerId(editing?.ownerId ?? '');
      setProjectId(editing?.projectId ?? '');
      setMemberIds(editing?.members.map((m) => m.userId) ?? []);
    }
  }, [open, editing]);

  const mutation = useMutation({
    mutationFn: async () => {
      const input = {
        name: name.trim(),
        description: description.trim() || null,
        ownerId: ownerId || null,
        projectId: projectId || null,
        memberIds,
      };
      return isEdit && editing
        ? updateModuleArea(editing.id, input)
        : createModuleArea(input);
    },
    onSuccess: () => {
      queryClient.invalidateQueries({ queryKey: ['module-areas'] });
      onClose();
    },
  });

  const canSubmit = name.trim().length > 0;

  return (
    <Modal open={open} onClose={onClose} title={isEdit ? 'Edit area' : 'New area'}>
      <form
        onSubmit={(e) => {
          e.preventDefault();
          if (canSubmit) mutation.mutate();
        }}
        className="flex flex-col gap-3"
      >
        <div>
          <label className="mb-1 block text-xs font-medium text-slate-600">Name</label>
          <input
            value={name}
            onChange={(e) => setName(e.target.value)}
            autoFocus
            placeholder="e.g. SBOne PTaaS"
            className="w-full rounded-md border border-slate-200 px-3 py-1.5 text-sm"
          />
        </div>
        <div>
          <label className="mb-1 block text-xs font-medium text-slate-600">Description</label>
          <textarea
            value={description}
            onChange={(e) => setDescription(e.target.value)}
            rows={2}
            className="w-full rounded-md border border-slate-200 px-3 py-1.5 text-sm"
          />
        </div>
        <div className="grid grid-cols-2 gap-3">
          <div>
            <label className="mb-1 block text-xs font-medium text-slate-600">Owner</label>
            <select
              value={ownerId}
              onChange={(e) => setOwnerId(e.target.value)}
              className="w-full rounded-md border border-slate-200 px-3 py-1.5 text-sm"
            >
              <option value="">No owner</option>
              {usersQuery.data?.map((u: User) => (
                <option key={u.id} value={u.id}>
                  {u.name}
                </option>
              ))}
            </select>
          </div>
          <div>
            <label className="mb-1 block text-xs font-medium text-slate-600">Project</label>
            <select
              value={projectId}
              onChange={(e) => setProjectId(e.target.value)}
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
        </div>
        <div>
          <label className="mb-1 block text-xs font-medium text-slate-600">
            Supporting members
          </label>
          <div className="max-h-40 overflow-y-auto rounded-md border border-slate-200 p-2">
            {usersQuery.data?.map((u: User) => (
              <label key={u.id} className="flex items-center gap-2 py-0.5 text-sm">
                <input
                  type="checkbox"
                  checked={memberIds.includes(u.id)}
                  onChange={(e) =>
                    setMemberIds((prev) =>
                      e.target.checked ? [...prev, u.id] : prev.filter((id) => id !== u.id),
                    )
                  }
                  className="h-3.5 w-3.5 rounded border-slate-300"
                />
                {u.name}
              </label>
            ))}
          </div>
        </div>

        {mutation.isError && (
          <p className="text-sm text-red-600">
            {getErrorMessage(mutation.error, 'Failed to save area.')}
          </p>
        )}

        <div className="mt-2 flex justify-end gap-2">
          <button
            type="button"
            onClick={onClose}
            className="rounded-md px-3 py-1.5 text-sm font-medium text-slate-600 hover:bg-slate-100"
          >
            Cancel
          </button>
          <button
            type="submit"
            disabled={!canSubmit || mutation.isPending}
            className="flex items-center gap-1.5 rounded-md bg-slate-900 px-4 py-1.5 text-sm font-medium text-white hover:bg-slate-800 disabled:opacity-50"
          >
            {mutation.isPending && <Loader2 className="h-4 w-4 animate-spin" />}
            {isEdit ? 'Save changes' : 'Create area'}
          </button>
        </div>
      </form>
    </Modal>
  );
}
