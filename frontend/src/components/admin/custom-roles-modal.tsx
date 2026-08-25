'use client';

import { useState } from 'react';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import {
  createCustomRole,
  deleteCustomRole,
  fetchCustomRoles,
  updateCustomRole,
} from '@/lib/custom-roles-api';
import { getErrorMessage } from '@/lib/error';
import { Modal } from '@/components/ui/modal';
import { ConfirmDialog } from '@/components/ui/confirm-dialog';
import { CustomRole, Role } from '@/lib/types';
import { Loader2, Trash2 } from 'lucide-react';

const ALL_ROLES: Role[] = [Role.ADMIN, Role.TEAM_LEAD, Role.MEMBER, Role.REVIEWER];

interface CustomRolesModalProps {
  open: boolean;
  onClose: () => void;
}

export function CustomRolesModal({ open, onClose }: CustomRolesModalProps) {
  const queryClient = useQueryClient();
  const [newName, setNewName] = useState('');
  const [newTier, setNewTier] = useState<Role>(Role.MEMBER);
  const [deleteTarget, setDeleteTarget] = useState<CustomRole | null>(null);
  const [edits, setEdits] = useState<Record<string, { name: string; tier: Role }>>({});

  const rolesQuery = useQuery({
    queryKey: ['custom-roles'],
    queryFn: fetchCustomRoles,
    enabled: open,
  });

  const invalidate = () => {
    queryClient.invalidateQueries({ queryKey: ['custom-roles'] });
    queryClient.invalidateQueries({ queryKey: ['users'] });
    queryClient.invalidateQueries({ queryKey: ['dashboard'] });
  };

  const createMutation = useMutation({
    mutationFn: () => createCustomRole({ name: newName.trim(), tier: newTier }),
    onSuccess: () => {
      setNewName('');
      setNewTier(Role.MEMBER);
      invalidate();
    },
  });

  const updateMutation = useMutation({
    mutationFn: ({ id, name, tier }: { id: string; name: string; tier: Role }) =>
      updateCustomRole(id, { name, tier }),
    onSuccess: (_data, { id }) => {
      setEdits((prev) => {
        const next = { ...prev };
        delete next[id];
        return next;
      });
      invalidate();
    },
  });

  const deleteMutation = useMutation({
    mutationFn: (id: string) => deleteCustomRole(id),
    onSuccess: () => {
      setDeleteTarget(null);
      invalidate();
    },
  });

  const editFor = (role: CustomRole) => edits[role.id] ?? { name: role.name, tier: role.tier };
  const isDirty = (role: CustomRole) => {
    const edit = editFor(role);
    return edit.name !== role.name || edit.tier !== role.tier;
  };

  return (
    <>
      <Modal open={open} onClose={onClose} title="Manage roles" maxWidth="max-w-lg">
        <div className="flex flex-col gap-4">
          <div className="flex flex-col gap-2">
            {rolesQuery.isLoading && <p className="text-xs text-slate-400">Loading...</p>}
            {(rolesQuery.data ?? []).map((role) => {
              const edit = editFor(role);
              const dirty = isDirty(role);
              return (
                <div
                  key={role.id}
                  className="flex items-center gap-2 rounded-md border border-slate-200 p-2"
                >
                  <input
                    value={edit.name}
                    onChange={(e) =>
                      setEdits((prev) => ({
                        ...prev,
                        [role.id]: { ...edit, name: e.target.value },
                      }))
                    }
                    className="flex-1 rounded-md border border-slate-200 px-2 py-1 text-sm"
                  />
                  <select
                    value={edit.tier}
                    onChange={(e) =>
                      setEdits((prev) => ({
                        ...prev,
                        [role.id]: { ...edit, tier: e.target.value as Role },
                      }))
                    }
                    className="rounded-md border border-slate-200 px-2 py-1 text-xs"
                  >
                    {ALL_ROLES.map((r) => (
                      <option key={r} value={r}>
                        {r}
                      </option>
                    ))}
                  </select>
                  {dirty && (
                    <button
                      type="button"
                      onClick={() =>
                        updateMutation.mutate({ id: role.id, name: edit.name.trim(), tier: edit.tier })
                      }
                      disabled={updateMutation.isPending || !edit.name.trim()}
                      className="rounded-md bg-slate-900 px-2.5 py-1 text-xs font-medium text-white hover:bg-slate-800 disabled:opacity-50"
                    >
                      Save
                    </button>
                  )}
                  <button
                    type="button"
                    onClick={() => setDeleteTarget(role)}
                    className="text-slate-400 hover:text-red-600"
                  >
                    <Trash2 className="h-3.5 w-3.5" />
                  </button>
                </div>
              );
            })}
            {rolesQuery.data && rolesQuery.data.length === 0 && (
              <p className="text-xs text-slate-400">No custom roles yet.</p>
            )}
          </div>

          <form
            onSubmit={(e) => {
              e.preventDefault();
              if (newName.trim()) createMutation.mutate();
            }}
            className="flex items-center gap-2 border-t border-slate-100 pt-3"
          >
            <input
              value={newName}
              onChange={(e) => setNewName(e.target.value)}
              placeholder="New role name"
              className="flex-1 rounded-md border border-slate-200 px-2 py-1.5 text-sm"
            />
            <select
              value={newTier}
              onChange={(e) => setNewTier(e.target.value as Role)}
              className="rounded-md border border-slate-200 px-2 py-1.5 text-sm"
            >
              {ALL_ROLES.map((r) => (
                <option key={r} value={r}>
                  {r}
                </option>
              ))}
            </select>
            <button
              type="submit"
              disabled={!newName.trim() || createMutation.isPending}
              className="flex items-center gap-1.5 rounded-md bg-slate-900 px-3 py-1.5 text-sm font-medium text-white hover:bg-slate-800 disabled:opacity-50"
            >
              {createMutation.isPending && <Loader2 className="h-3.5 w-3.5 animate-spin" />}
              Add
            </button>
          </form>

          {(createMutation.isError || updateMutation.isError || deleteMutation.isError) && (
            <p className="text-sm text-red-600">
              {getErrorMessage(
                createMutation.error ?? updateMutation.error ?? deleteMutation.error,
                'That action failed.',
              )}
            </p>
          )}
        </div>
      </Modal>
      <ConfirmDialog
        open={!!deleteTarget}
        title="Delete role"
        message={
          deleteTarget
            ? `Delete "${deleteTarget.name}"? Anyone currently holding it keeps their current permissions but loses the label.`
            : ''
        }
        confirmLabel="Delete"
        danger
        pending={deleteMutation.isPending}
        onConfirm={() => deleteTarget && deleteMutation.mutate(deleteTarget.id)}
        onCancel={() => setDeleteTarget(null)}
      />
    </>
  );
}
