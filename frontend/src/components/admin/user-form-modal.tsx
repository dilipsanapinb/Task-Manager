'use client';

import { useEffect, useState } from 'react';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { Role, SeniorityLevel, User } from '@/lib/types';
import { createUser, fetchUsers, updateUser } from '@/lib/users-api';
import { fetchCustomRoles } from '@/lib/custom-roles-api';
import { getErrorMessage } from '@/lib/error';
import { Modal } from '@/components/ui/modal';
import { Loader2 } from 'lucide-react';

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

type EditingUser = Pick<User, 'id' | 'name' | 'role' | 'managerId' | 'seniority' | 'customRoleId'>;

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
  const [managerId, setManagerId] = useState<string>('');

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

  useEffect(() => {
    if (open) {
      setName(editing?.name ?? '');
      setEmail('');
      setPassword('');
      setRole(editing?.role ?? Role.MEMBER);
      setCustomRoleId(editing?.customRoleId ?? '');
      setSeniority(editing?.seniority ?? '');
      setManagerId(editing?.managerId ?? '');
    }
  }, [open, editing]);

  const mutation = useMutation({
    mutationFn: async () => {
      const shared = {
        seniority: seniority || null,
        managerId: managerId || null,
        customRoleId: customRoleId || null,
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
              <input
                type="password"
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
