'use client';

import { useMemo, useState } from 'react';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import {
  assignUserToWorkspace,
  createWorkspace,
  removeUserFromWorkspace,
  deleteWorkspace,
  fetchAllWorkspaceUsers,
  fetchWorkspaces,
  type WorkspaceUserEntry,
} from '@/lib/workspaces-api';
import { createUser } from '@/lib/users-api';
import { getErrorMessage } from '@/lib/error';
import { Modal } from '@/components/ui/modal';
import { ConfirmDialog } from '@/components/ui/confirm-dialog';
import { Role, Workspace } from '@/lib/types';
import { ArrowLeft, Loader2, Plus, Trash2, UserMinus, UserPlus, Users } from 'lucide-react';
import { PasswordInput } from '@/components/ui/password-input';

interface WorkspacesModalProps {
  open: boolean;
  onClose: () => void;
}

const ASSIGNABLE_ROLES: Role[] = [Role.ADMIN, Role.TEAM_LEAD, Role.MEMBER, Role.REVIEWER];

export function WorkspacesModal({ open, onClose }: WorkspacesModalProps) {
  const queryClient = useQueryClient();
  const [name, setName] = useState('');
  const [deleteTarget, setDeleteTarget] = useState<Workspace | null>(null);
  const [managingId, setManagingId] = useState<string | null>(null);

  const workspacesQuery = useQuery({
    queryKey: ['workspaces'],
    queryFn: fetchWorkspaces,
    enabled: open,
  });
  const usersQuery = useQuery({
    queryKey: ['workspace-users'],
    queryFn: fetchAllWorkspaceUsers,
    enabled: open,
  });

  const invalidate = () => {
    queryClient.invalidateQueries({ queryKey: ['workspaces'] });
    queryClient.invalidateQueries({ queryKey: ['workspace-users'] });
    queryClient.invalidateQueries({ queryKey: ['users'] });
    queryClient.invalidateQueries({ queryKey: ['dashboard', 'admin'] });
  };

  const createMutation = useMutation({
    mutationFn: () => createWorkspace(name.trim()),
    onSuccess: () => {
      setName('');
      invalidate();
    },
  });
  const deleteMutation = useMutation({
    mutationFn: (id: string) => deleteWorkspace(id),
    onSuccess: () => {
      setDeleteTarget(null);
      invalidate();
    },
  });

  const managing = useMemo(
    () => workspacesQuery.data?.find((w) => w.id === managingId) ?? null,
    [workspacesQuery.data, managingId],
  );

  const close = () => {
    setManagingId(null);
    setName('');
    onClose();
  };

  return (
    <Modal
      open={open}
      onClose={close}
      title={managing ? `Members — ${managing.name}` : 'Workspaces'}
      maxWidth="max-w-3xl"
    >
      {managing ? (
        <MemberManager
          workspace={managing}
          onBack={() => setManagingId(null)}
          onChanged={invalidate}
          usersLoading={usersQuery.isLoading}
          allUsers={usersQuery.data ?? []}
        />
      ) : (
        <div className="flex flex-col gap-4">
          <p className="text-sm text-slate-500">
            Each workspace is isolated — tasks, teams, and projects are never shared across
            workspaces. A person can be a member of several workspaces (e.g. one per department) and
            switch between them from the sidebar.
          </p>

          <form
            onSubmit={(e) => {
              e.preventDefault();
              if (name.trim()) createMutation.mutate();
            }}
            className="flex items-end gap-2"
          >
            <div className="flex-1">
              <label className="mb-1 block text-xs font-medium text-slate-600">New workspace</label>
              <input
                value={name}
                onChange={(e) => setName(e.target.value)}
                placeholder="e.g. Marketing"
                className="w-full rounded-md border border-slate-200 px-3 py-1.5 text-sm"
              />
            </div>
            <button
              type="submit"
              disabled={!name.trim() || createMutation.isPending}
              className="flex items-center gap-1.5 rounded-md bg-slate-900 px-3 py-1.5 text-sm font-medium text-white hover:bg-slate-800 disabled:opacity-50"
            >
              {createMutation.isPending ? (
                <Loader2 className="h-4 w-4 animate-spin" />
              ) : (
                <Plus className="h-4 w-4" />
              )}
              Create
            </button>
          </form>
          {createMutation.isError && (
            <p className="text-sm text-red-600">
              {getErrorMessage(createMutation.error, 'Failed to create workspace.')}
            </p>
          )}

          <div className="flex flex-col divide-y divide-slate-100 rounded-md border border-slate-200">
            {workspacesQuery.isLoading && (
              <p className="px-3 py-3 text-sm text-slate-400">Loading...</p>
            )}
            {workspacesQuery.data?.map((ws) => (
              <div key={ws.id} className="flex items-center justify-between px-3 py-2.5">
                <div>
                  <div className="flex items-center gap-2 text-sm font-medium text-slate-800">
                    {ws.name}
                    {ws.isDefault && (
                      <span className="rounded-full bg-slate-100 px-2 py-0.5 text-[10px] font-medium text-slate-500">
                        Default
                      </span>
                    )}
                  </div>
                  <div className="text-xs text-slate-400">
                    {ws._count?.members ?? 0} member{(ws._count?.members ?? 0) === 1 ? '' : 's'}
                  </div>
                </div>
                <div className="flex items-center gap-1">
                  <button
                    type="button"
                    onClick={() => setManagingId(ws.id)}
                    className="flex items-center gap-1 rounded-md border border-slate-200 px-2.5 py-1 text-xs font-medium text-slate-600 hover:bg-slate-50"
                  >
                    <Users className="h-3.5 w-3.5" /> Members
                  </button>
                  {!ws.isDefault && (
                    <button
                      type="button"
                      onClick={() => setDeleteTarget(ws)}
                      className="rounded-md p-1.5 text-slate-400 hover:bg-red-50 hover:text-red-600"
                      title="Delete workspace"
                    >
                      <Trash2 className="h-4 w-4" />
                    </button>
                  )}
                </div>
              </div>
            ))}
          </div>
          {deleteMutation.isError && (
            <p className="text-sm text-red-600">
              {getErrorMessage(deleteMutation.error, 'Failed to delete workspace.')}
            </p>
          )}
        </div>
      )}

      <ConfirmDialog
        open={!!deleteTarget}
        title="Delete workspace"
        message={`Delete "${deleteTarget?.name ?? 'this workspace'}"? It must have no members. This can't be undone.`}
        confirmLabel="Delete"
        danger
        pending={deleteMutation.isPending}
        onConfirm={() => {
          if (deleteTarget) deleteMutation.mutate(deleteTarget.id);
        }}
        onCancel={() => setDeleteTarget(null)}
      />
    </Modal>
  );
}

function MemberManager({
  workspace,
  onBack,
  onChanged,
  usersLoading,
  allUsers,
}: {
  workspace: Workspace;
  onBack: () => void;
  onChanged: () => void;
  usersLoading: boolean;
  allUsers: WorkspaceUserEntry[];
}) {
  const [selectedUserId, setSelectedUserId] = useState('');
  const [showCreate, setShowCreate] = useState(false);
  const [newName, setNewName] = useState('');
  const [newEmail, setNewEmail] = useState('');
  const [newPassword, setNewPassword] = useState('');
  const [newRole, setNewRole] = useState<Role>(Role.MEMBER);

  const isMember = (u: WorkspaceUserEntry) =>
    u.workspaceMemberships.some((m) => m.workspace.id === workspace.id);
  const members = allUsers.filter(isMember);
  const others = allUsers.filter((u) => !isMember(u));

  const assignMutation = useMutation({
    mutationFn: (userId: string) => assignUserToWorkspace(workspace.id, userId),
    onSuccess: () => {
      setSelectedUserId('');
      onChanged();
    },
  });

  const removeMutation = useMutation({
    mutationFn: (userId: string) => removeUserFromWorkspace(workspace.id, userId),
    onSuccess: onChanged,
  });

  const createMutation = useMutation({
    mutationFn: () =>
      createUser({
        name: newName.trim(),
        email: newEmail.trim(),
        password: newPassword,
        role: newRole,
        workspaceId: workspace.id,
      }),
    onSuccess: () => {
      setShowCreate(false);
      setNewName('');
      setNewEmail('');
      setNewPassword('');
      setNewRole(Role.MEMBER);
      onChanged();
    },
  });

  const canCreate =
    newName.trim().length > 0 && newEmail.trim().length > 0 && newPassword.length >= 8;

  return (
    <div className="flex flex-col gap-4">
      <button
        type="button"
        onClick={onBack}
        className="flex items-center gap-1 self-start text-xs font-medium text-slate-500 hover:text-slate-800"
      >
        <ArrowLeft className="h-3.5 w-3.5" /> All workspaces
      </button>

      {/* Assign an existing user (from any workspace) */}
      <div className="rounded-md border border-slate-200 p-3">
        <label className="mb-1 block text-xs font-medium text-slate-600">
          Assign an existing user
        </label>
        <div className="flex items-center gap-2">
          <select
            value={selectedUserId}
            onChange={(e) => setSelectedUserId(e.target.value)}
            className="flex-1 rounded-md border border-slate-200 px-3 py-1.5 text-sm"
          >
            <option value="">
              {usersLoading ? 'Loading users…' : 'Select a user to add…'}
            </option>
            {others.map((u) => (
              <option key={u.id} value={u.id}>
                {u.name} ({u.email}) — in{' '}
                {u.workspaceMemberships.map((m) => m.workspace.name).join(', ') || 'no workspace'}
              </option>
            ))}
          </select>
          <button
            type="button"
            onClick={() => selectedUserId && assignMutation.mutate(selectedUserId)}
            disabled={!selectedUserId || assignMutation.isPending}
            className="flex items-center gap-1.5 rounded-md bg-slate-900 px-3 py-1.5 text-sm font-medium text-white hover:bg-slate-800 disabled:opacity-50"
          >
            {assignMutation.isPending ? (
              <Loader2 className="h-4 w-4 animate-spin" />
            ) : (
              <UserPlus className="h-4 w-4" />
            )}
            Add
          </button>
        </div>
        <p className="mt-1 text-[11px] text-slate-400">
          They keep their other workspaces and can switch between them.
        </p>
        {assignMutation.isError && (
          <p className="mt-1 text-xs text-red-600">
            {getErrorMessage(assignMutation.error, 'Failed to assign user.')}
          </p>
        )}
      </div>

      {/* Or create a brand-new user directly in this workspace */}
      <div className="rounded-md border border-slate-200 p-3">
        <button
          type="button"
          onClick={() => setShowCreate((v) => !v)}
          className="flex items-center gap-1.5 text-xs font-medium text-slate-700 hover:text-slate-900"
        >
          <Plus className="h-3.5 w-3.5" /> Create a new user in this workspace
        </button>
        {showCreate && (
          <form
            onSubmit={(e) => {
              e.preventDefault();
              if (canCreate) createMutation.mutate();
            }}
            className="mt-3 flex flex-col gap-2"
          >
            <div className="grid grid-cols-2 gap-2">
              <input
                value={newName}
                onChange={(e) => setNewName(e.target.value)}
                placeholder="Name"
                className="rounded-md border border-slate-200 px-3 py-1.5 text-sm"
              />
              <input
                type="email"
                value={newEmail}
                onChange={(e) => setNewEmail(e.target.value)}
                placeholder="name@company.com"
                className="rounded-md border border-slate-200 px-3 py-1.5 text-sm"
              />
              <PasswordInput
                value={newPassword}
                onChange={(e) => setNewPassword(e.target.value)}
                placeholder="Password (min 8)"
                className="rounded-md border border-slate-200 px-3 py-1.5 text-sm"
              />
              <select
                value={newRole}
                onChange={(e) => setNewRole(e.target.value as Role)}
                className="rounded-md border border-slate-200 px-3 py-1.5 text-sm"
              >
                {ASSIGNABLE_ROLES.map((r) => (
                  <option key={r} value={r}>
                    {r}
                  </option>
                ))}
              </select>
            </div>
            <button
              type="submit"
              disabled={!canCreate || createMutation.isPending}
              className="flex items-center justify-center gap-1.5 self-start rounded-md bg-slate-900 px-3 py-1.5 text-sm font-medium text-white hover:bg-slate-800 disabled:opacity-50"
            >
              {createMutation.isPending && <Loader2 className="h-4 w-4 animate-spin" />}
              Create user
            </button>
            {createMutation.isError && (
              <p className="text-xs text-red-600">
                {getErrorMessage(createMutation.error, 'Failed to create user.')}
              </p>
            )}
          </form>
        )}
      </div>

      {/* Current members */}
      <div>
        <p className="mb-2 text-xs font-semibold uppercase tracking-wide text-slate-500">
          Members ({members.length})
        </p>
        <div className="flex flex-col divide-y divide-slate-100 rounded-md border border-slate-200">
          {usersLoading && <p className="px-3 py-3 text-sm text-slate-400">Loading...</p>}
          {!usersLoading && members.length === 0 && (
            <p className="px-3 py-3 text-sm text-slate-400">No members yet.</p>
          )}
          {members.map((u) => {
            const onlyWorkspace = u.workspaceMemberships.length <= 1;
            return (
              <div key={u.id} className="flex items-center justify-between gap-2 px-3 py-2 text-sm">
                <span className="flex items-center gap-2 text-slate-800">
                  {u.name}
                  {u.workspaceId === workspace.id && (
                    <span className="rounded-full bg-slate-100 px-2 py-0.5 text-[10px] font-medium text-slate-500">
                      Home
                    </span>
                  )}
                </span>
                <span className="flex items-center gap-2 text-xs text-slate-400">
                  {u.email} · {u.role}
                  <button
                    type="button"
                    onClick={() => removeMutation.mutate(u.id)}
                    disabled={onlyWorkspace || removeMutation.isPending}
                    className="rounded-md p-1 text-slate-400 hover:bg-red-50 hover:text-red-600 disabled:cursor-not-allowed disabled:opacity-40 disabled:hover:bg-transparent disabled:hover:text-slate-400"
                    title={
                      onlyWorkspace
                        ? "This is the user's only workspace"
                        : 'Remove from this workspace'
                    }
                  >
                    <UserMinus className="h-3.5 w-3.5" />
                  </button>
                </span>
              </div>
            );
          })}
        </div>
        {removeMutation.isError && (
          <p className="mt-1 text-xs text-red-600">
            {getErrorMessage(removeMutation.error, 'Failed to remove user.')}
          </p>
        )}
      </div>
    </div>
  );
}
