'use client';

import { useEffect, useState } from 'react';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { DevelopmentStage, Role, SeniorityLevel, User } from '@/lib/types';
import { createUser, fetchUsers, updateUser } from '@/lib/users-api';
import { fetchCustomRoles } from '@/lib/custom-roles-api';
import { fetchWorkspaces } from '@/lib/workspaces-api';
import { getErrorMessage } from '@/lib/error';
import { DEVELOPMENT_STAGE_LABELS, DEVELOPMENT_STAGE_ORDER } from '@/lib/user-ui';
import { Modal } from '@/components/ui/modal';
import { Loader2 } from 'lucide-react';
import { PasswordInput } from '@/components/ui/password-input';

const ALL_ROLES: Role[] = [Role.ADMIN, Role.TEAM_LEAD, Role.MEMBER, Role.REVIEWER];
const ALL_SENIORITY_LEVELS: SeniorityLevel[] = [
  SeniorityLevel.SENIOR,
  SeniorityLevel.JUNIOR,
  SeniorityLevel.INTERN,
];
const SENIORITY_LABELS: Record<SeniorityLevel, string> = {
  SENIOR: 'Senior',
  JUNIOR: 'Junior',
  INTERN: 'Intern',
};

type EditingUser = Pick<
  User,
  | 'id'
  | 'name'
  | 'role'
  | 'managerId'
  | 'seniority'
  | 'developmentStage'
  | 'customRoleId'
  | 'workspaceId'
>;

interface UserFormModalProps {
  open: boolean;
  onClose: () => void;
  /** Set for edit mode; null/undefined for create mode. */
  editing?: EditingUser | null;
}

export function UserFormModal({ open, onClose, editing }: UserFormModalProps) {
  const queryClient = useQueryClient();
  const isEdit = !!editing;

  const [name, setName] = useState('');
  const [email, setEmail] = useState('');
  const [password, setPassword] = useState('');
  const [role, setRole] = useState<Role>(Role.MEMBER);
  const [customRoleId, setCustomRoleId] = useState<string>('');
  const [seniority, setSeniority] = useState<SeniorityLevel | ''>('');
  const [developmentStage, setDevelopmentStage] = useState<DevelopmentStage | ''>('');
  const [managerId, setManagerId] = useState<string>('');
  const [workspaceId, setWorkspaceId] = useState<string>('');

  const usersQuery = useQuery({
    queryKey: ['users'],
    queryFn: fetchUsers,
    enabled: open,
  });
  const customRolesQuery = useQuery({
    queryKey: ['custom-roles'],
    queryFn: fetchCustomRoles,
    enabled: open,
  });
  const workspacesQuery = useQuery({
    queryKey: ['workspaces'],
    queryFn: fetchWorkspaces,
    enabled: open,
  });

  useEffect(() => {
    if (open) {
      setName(editing?.name ?? '');
      setEmail('');
      setPassword('');
      setRole(editing?.role ?? Role.MEMBER);
      setCustomRoleId(editing?.customRoleId ?? '');
      setSeniority(editing?.seniority ?? '');
      setDevelopmentStage(editing?.developmentStage ?? '');
      setManagerId(editing?.managerId ?? '');
      setWorkspaceId(editing?.workspaceId ?? '');
    }
  }, [open, editing]);

  const mutation = useMutation({
    mutationFn: async () => {
      const shared = {
        seniority: seniority || null,
        developmentStage: developmentStage || null,
        managerId: managerId || null,
        customRoleId: customRoleId || null,
        // Omit on create when unset so the backend defaults to the default
        // workspace; on edit an explicit value changes the home workspace
        // (other memberships are kept).
        workspaceId: workspaceId || undefined,
      };
      if (isEdit && editing) {
        return updateUser(editing.id, { name: name.trim(), role, ...shared });
      }
      return createUser({ name: name.trim(), email: email.trim(), password, role, ...shared });
    },
    onSuccess: () => {
      queryClient.invalidateQueries({ queryKey: ['dashboard', 'admin'] });
      queryClient.invalidateQueries({ queryKey: ['users'] });
      onClose();
    },
  });

  const canSubmit = isEdit
    ? name.trim().length > 0
    : name.trim().length > 0 && email.trim().length > 0 && password.length >= 8;

  // A person can't mentor themselves, and only active accounts make sense as a manager/mentor.
  const managerOptions = (usersQuery.data ?? []).filter(
    (u) => u.isActive && u.id !== editing?.id,
  );

  return (
    <Modal open={open} onClose={onClose} title={isEdit ? 'Edit user' : 'Add user'}>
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
            className="w-full rounded-md border border-slate-200 px-3 py-1.5 text-sm"
          />
        </div>

        {!isEdit && (
          <>
            <div>
              <label className="mb-1 block text-xs font-medium text-slate-600">Email</label>
              <input
                type="email"
                value={email}
                onChange={(e) => setEmail(e.target.value)}
                placeholder="name@company.com"
                className="w-full rounded-md border border-slate-200 px-3 py-1.5 text-sm"
              />
            </div>
            <div>
              <label className="mb-1 block text-xs font-medium text-slate-600">Password</label>
              <PasswordInput
                value={password}
                onChange={(e) => setPassword(e.target.value)}
                placeholder="At least 8 characters"
                className="w-full rounded-md border border-slate-200 px-3 py-1.5 text-sm"
              />
            </div>
          </>
        )}

        <div className="grid grid-cols-2 gap-3">
          <div>
            <label className="mb-1 block text-xs font-medium text-slate-600">Role</label>
            <select
              value={role}
              onChange={(e) => setRole(e.target.value as Role)}
              disabled={!!customRoleId}
              title={customRoleId ? 'Derived from the selected custom role' : undefined}
              className="w-full rounded-md border border-slate-200 px-3 py-1.5 text-sm disabled:bg-slate-100 disabled:text-slate-400"
            >
              {ALL_ROLES.map((r) => (
                <option key={r} value={r}>
                  {r}
                </option>
              ))}
            </select>
          </div>
          <div>
            <label className="mb-1 block text-xs font-medium text-slate-600">Custom role</label>
            <select
              value={customRoleId}
              onChange={(e) => {
                const id = e.target.value;
                setCustomRoleId(id);
                const picked = customRolesQuery.data?.find((cr) => cr.id === id);
                if (picked) setRole(picked.tier);
              }}
              className="w-full rounded-md border border-slate-200 px-3 py-1.5 text-sm"
            >
              <option value="">— Use base role —</option>
              {customRolesQuery.data?.map((cr) => (
                <option key={cr.id} value={cr.id}>
                  {cr.name} ({cr.tier})
                </option>
              ))}
            </select>
          </div>
          <div>
            <label className="mb-1 block text-xs font-medium text-slate-600">Seniority</label>
            <select
              value={seniority}
              onChange={(e) => setSeniority(e.target.value as SeniorityLevel | '')}
              className="w-full rounded-md border border-slate-200 px-3 py-1.5 text-sm"
            >
              <option value="">Not set</option>
              {ALL_SENIORITY_LEVELS.map((s) => (
                <option key={s} value={s}>
                  {SENIORITY_LABELS[s]}
                </option>
              ))}
            </select>
          </div>
          <div>
            <label className="mb-1 block text-xs font-medium text-slate-600">
              Development stage
            </label>
            <select
              value={developmentStage}
              onChange={(e) => setDevelopmentStage(e.target.value as DevelopmentStage | '')}
              className="w-full rounded-md border border-slate-200 px-3 py-1.5 text-sm"
            >
              <option value="">Not set</option>
              {DEVELOPMENT_STAGE_ORDER.map((s) => (
                <option key={s} value={s}>
                  {DEVELOPMENT_STAGE_LABELS[s]}
                </option>
              ))}
            </select>
          </div>
        </div>

        <div>
          <label className="mb-1 block text-xs font-medium text-slate-600">Manager / mentor</label>
          <select
            value={managerId}
            onChange={(e) => setManagerId(e.target.value)}
            className="w-full rounded-md border border-slate-200 px-3 py-1.5 text-sm"
          >
            <option value="">No manager</option>
            {managerOptions.map((u) => (
              <option key={u.id} value={u.id}>
                {u.name}
              </option>
            ))}
          </select>
        </div>

        <div>
          <label className="mb-1 block text-xs font-medium text-slate-600">Home workspace</label>
          <select
            value={workspaceId}
            onChange={(e) => setWorkspaceId(e.target.value)}
            className="w-full rounded-md border border-slate-200 px-3 py-1.5 text-sm"
          >
            {!isEdit && <option value="">Default workspace</option>}
            {workspacesQuery.data?.map((ws) => (
              <option key={ws.id} value={ws.id}>
                {ws.name}
              </option>
            ))}
          </select>
          <p className="mt-1 text-[11px] text-slate-400">
            Where the user lands by default. Add them to more workspaces from Admin → Workspaces.
          </p>
        </div>

        {mutation.isError && (
          <p className="text-sm text-red-600">
            {getErrorMessage(mutation.error, 'Failed to save user.')}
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
            {isEdit ? 'Save changes' : 'Create user'}
          </button>
        </div>
      </form>
    </Modal>
  );
}
