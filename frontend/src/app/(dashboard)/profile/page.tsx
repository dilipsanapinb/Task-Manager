'use client';

import { useRef, useState } from 'react';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { useAuthStore } from '@/store/auth-store';
import { apiClient } from '@/lib/api-client';
import { Project } from '@/lib/types';
import { changePassword, updateOwnProfile } from '@/lib/profile-api';
import { uploadAvatar } from '@/lib/uploads-api';
import { getErrorMessage } from '@/lib/error';
import { Avatar } from '@/components/teams/avatar';
import { SENIORITY_LABELS, SENIORITY_STYLES } from '@/lib/user-ui';
import { format, parseISO } from 'date-fns';
import { Camera, Check, Loader2, Pencil, X } from 'lucide-react';
import { PasswordInput } from '@/components/ui/password-input';

export default function ProfilePage() {
  const user = useAuthStore((s) => s.user);
  const setUser = useAuthStore((s) => s.setUser);
  const queryClient = useQueryClient();
  const fileInputRef = useRef<HTMLInputElement>(null);
  const [skillInput, setSkillInput] = useState('');
  const [editingName, setEditingName] = useState(false);
  const [nameInput, setNameInput] = useState('');
  const [currentPassword, setCurrentPassword] = useState('');
  const [newPassword, setNewPassword] = useState('');
  const [confirmPassword, setConfirmPassword] = useState('');
  const [passwordSuccess, setPasswordSuccess] = useState(false);

  const projectsQuery = useQuery({
    queryKey: ['projects'],
    queryFn: async () => (await apiClient.get<Project[]>('/projects')).data,
  });

  const avatarMutation = useMutation({
    mutationFn: async (file: File) => {
      const uploaded = await uploadAvatar(file);
      return updateOwnProfile({ avatarUrl: uploaded.url });
    },
    onSuccess: (updated) => {
      setUser(updated);
      queryClient.invalidateQueries({ queryKey: ['users'] });
    },
  });

  const skillsMutation = useMutation({
    mutationFn: (skills: string[]) => updateOwnProfile({ skills }),
    onSuccess: (updated) => {
      setUser(updated);
      queryClient.invalidateQueries({ queryKey: ['users'] });
    },
  });

  const nameMutation = useMutation({
    mutationFn: (name: string) => updateOwnProfile({ name }),
    onSuccess: (updated) => {
      setUser(updated);
      setEditingName(false);
      queryClient.invalidateQueries({ queryKey: ['users'] });
      queryClient.invalidateQueries({ queryKey: ['dashboard', 'admin'] });
    },
  });

  const passwordMutation = useMutation({
    mutationFn: () => changePassword({ currentPassword, newPassword }),
    onSuccess: () => {
      setCurrentPassword('');
      setNewPassword('');
      setConfirmPassword('');
      setPasswordSuccess(true);
    },
    onError: () => setPasswordSuccess(false),
  });

  if (!user) return null;

  const addSkill = () => {
    const skill = skillInput.trim();
    if (skill && !user.skills.includes(skill)) {
      skillsMutation.mutate([...user.skills, skill]);
    }
    setSkillInput('');
  };

  const removeSkill = (skill: string) => {
    skillsMutation.mutate(user.skills.filter((s) => s !== skill));
  };

  const startEditingName = () => {
    setNameInput(user.name);
    nameMutation.reset();
    setEditingName(true);
  };

  const saveName = () => {
    const trimmed = nameInput.trim();
    if (!trimmed || trimmed === user.name) {
      setEditingName(false);
      return;
    }
    nameMutation.mutate(trimmed);
  };

  const passwordsMismatch =
    newPassword.length > 0 && confirmPassword.length > 0 && newPassword !== confirmPassword;
  const canSubmitPassword =
    currentPassword.length > 0 &&
    newPassword.length >= 8 &&
    newPassword === confirmPassword &&
    !passwordMutation.isPending;

  return (
    <div className="mx-auto flex max-w-3xl flex-col gap-6">
      <div>
        <h1 className="text-2xl font-semibold text-slate-900">My Profile</h1>
        <p className="text-sm text-slate-500">Your account, skills, and assigned projects.</p>
      </div>

      <div className="rounded-lg border border-slate-200 bg-white p-4 shadow-sm">
        <div className="flex items-center gap-4">
          <div className="relative">
            <Avatar name={user.name} avatarUrl={user.avatarUrl} className="h-16 w-16 text-lg" />
            <button
              type="button"
              onClick={() => fileInputRef.current?.click()}
              disabled={avatarMutation.isPending}
              className="absolute -bottom-1 -right-1 flex h-6 w-6 items-center justify-center rounded-full bg-slate-900 text-white hover:bg-slate-800 disabled:opacity-50"
              aria-label="Change profile picture"
            >
              {avatarMutation.isPending ? (
                <Loader2 className="h-3.5 w-3.5 animate-spin" />
              ) : (
                <Camera className="h-3.5 w-3.5" />
              )}
            </button>
            <input
              ref={fileInputRef}
              type="file"
              accept="image/png,image/jpeg,image/gif,image/webp"
              className="hidden"
              onChange={(e) => {
                const file = e.target.files?.[0];
                if (file) avatarMutation.mutate(file);
                e.target.value = '';
              }}
            />
          </div>
          <div>
            {editingName ? (
              <div className="flex items-center gap-1.5">
                <input
                  value={nameInput}
                  onChange={(e) => setNameInput(e.target.value)}
                  onKeyDown={(e) => {
                    if (e.key === 'Enter') {
                      e.preventDefault();
                      saveName();
                    } else if (e.key === 'Escape') {
                      setEditingName(false);
                    }
                  }}
                  autoFocus
                  maxLength={100}
                  className="w-56 rounded-md border border-slate-300 px-2 py-1 text-base font-semibold text-slate-900 focus:border-slate-500 focus:outline-none focus:ring-1 focus:ring-slate-500"
                />
                <button
                  type="button"
                  onClick={saveName}
                  disabled={nameMutation.isPending}
                  className="flex h-7 w-7 items-center justify-center rounded-md bg-slate-900 text-white hover:bg-slate-800 disabled:opacity-50"
                  aria-label="Save name"
                >
                  {nameMutation.isPending ? (
                    <Loader2 className="h-3.5 w-3.5 animate-spin" />
                  ) : (
                    <Check className="h-3.5 w-3.5" />
                  )}
                </button>
                <button
                  type="button"
                  onClick={() => setEditingName(false)}
                  className="flex h-7 w-7 items-center justify-center rounded-md text-slate-500 hover:bg-slate-100"
                  aria-label="Cancel"
                >
                  <X className="h-3.5 w-3.5" />
                </button>
              </div>
            ) : (
              <div className="flex items-center gap-1.5">
                <p className="text-base font-semibold text-slate-900">{user.name}</p>
                <button
                  type="button"
                  onClick={startEditingName}
                  className="rounded-md p-1 text-slate-400 hover:bg-slate-100 hover:text-slate-700"
                  aria-label="Edit name"
                  title="Edit name"
                >
                  <Pencil className="h-3.5 w-3.5" />
                </button>
              </div>
            )}
            <p className="text-sm text-slate-500">{user.email}</p>
            <div className="mt-1 flex items-center gap-2 text-xs text-slate-500">
              <span>{user.customRole ? `${user.customRole.name} (${user.role})` : user.role}</span>
              {user.seniority && (
                <span className={`rounded-full px-2 py-0.5 font-medium ${SENIORITY_STYLES[user.seniority]}`}>
                  {SENIORITY_LABELS[user.seniority]}
                </span>
              )}
            </div>
          </div>
        </div>
        {avatarMutation.isError && (
          <p className="mt-2 text-sm text-red-600">
            {getErrorMessage(avatarMutation.error, 'Failed to upload profile picture.')}
          </p>
        )}
        {nameMutation.isError && (
          <p className="mt-2 text-sm text-red-600">
            {getErrorMessage(nameMutation.error, 'Failed to update name.')}
          </p>
        )}
        <p className="mt-3 text-xs text-slate-400">Member since {format(parseISO(user.createdAt), 'MMM d, yyyy')}</p>
      </div>

      <div className="rounded-lg border border-slate-200 bg-white p-4 shadow-sm">
        <h2 className="mb-2 text-xs font-semibold uppercase tracking-wide text-slate-500">Skills</h2>
        <div className="flex flex-wrap items-center gap-2">
          {user.skills.map((skill) => (
            <span
              key={skill}
              className="flex items-center gap-1 rounded-full bg-slate-100 px-2 py-1 text-xs text-slate-600"
            >
              {skill}
              <button
                type="button"
                onClick={() => removeSkill(skill)}
                className="text-slate-400 hover:text-slate-700"
                aria-label={`Remove ${skill}`}
              >
                <X className="h-3 w-3" />
              </button>
            </span>
          ))}
          <input
            value={skillInput}
            onChange={(e) => setSkillInput(e.target.value)}
            onKeyDown={(e) => {
              if (e.key === 'Enter') {
                e.preventDefault();
                addSkill();
              }
            }}
            placeholder="Add a skill, press Enter"
            className="w-40 rounded-md border border-slate-200 px-2 py-1 text-xs"
          />
        </div>
      </div>

      <div className="rounded-lg border border-slate-200 bg-white p-4 shadow-sm">
        <h2 className="mb-2 text-xs font-semibold uppercase tracking-wide text-slate-500">
          Change password
        </h2>
        <form
          onSubmit={(e) => {
            e.preventDefault();
            if (canSubmitPassword) passwordMutation.mutate();
          }}
          className="flex flex-col gap-3"
        >
          <div>
            <label className="mb-1 block text-xs font-medium text-slate-600">Current password</label>
            <PasswordInput
              value={currentPassword}
              onChange={(e) => {
                setCurrentPassword(e.target.value);
                setPasswordSuccess(false);
              }}
              wrapperClassName="max-w-sm"
              className="rounded-md border border-slate-200 px-3 py-1.5 text-sm"
            />
          </div>
          <div>
            <label className="mb-1 block text-xs font-medium text-slate-600">New password</label>
            <PasswordInput
              value={newPassword}
              onChange={(e) => {
                setNewPassword(e.target.value);
                setPasswordSuccess(false);
              }}
              placeholder="At least 8 characters"
              wrapperClassName="max-w-sm"
              className="rounded-md border border-slate-200 px-3 py-1.5 text-sm"
            />
          </div>
          <div>
            <label className="mb-1 block text-xs font-medium text-slate-600">Confirm new password</label>
            <PasswordInput
              value={confirmPassword}
              onChange={(e) => {
                setConfirmPassword(e.target.value);
                setPasswordSuccess(false);
              }}
              wrapperClassName="max-w-sm"
              className="rounded-md border border-slate-200 px-3 py-1.5 text-sm"
            />
            {passwordsMismatch && (
              <p className="mt-1 text-xs text-red-600">Passwords don&apos;t match.</p>
            )}
          </div>
          {passwordMutation.isError && (
            <p className="text-sm text-red-600">
              {getErrorMessage(passwordMutation.error, 'Failed to change password.')}
            </p>
          )}
          {passwordSuccess && <p className="text-sm text-green-700">Password changed.</p>}
          <div>
            <button
              type="submit"
              disabled={!canSubmitPassword}
              className="flex items-center gap-1.5 rounded-md bg-slate-900 px-4 py-1.5 text-sm font-medium text-white hover:bg-slate-800 disabled:opacity-50"
            >
              {passwordMutation.isPending && <Loader2 className="h-4 w-4 animate-spin" />}
              Change password
            </button>
          </div>
        </form>
      </div>

      <div className="rounded-lg border border-slate-200 bg-white p-4 shadow-sm">
        <h2 className="mb-2 text-xs font-semibold uppercase tracking-wide text-slate-500">
          Projects assigned
        </h2>
        {projectsQuery.isLoading && <p className="text-sm text-slate-500">Loading...</p>}
        {projectsQuery.data && projectsQuery.data.length === 0 && (
          <p className="text-sm text-slate-400">No projects assigned yet.</p>
        )}
        <ul className="divide-y divide-slate-100">
          {projectsQuery.data?.map((p) => (
            <li key={p.id} className="flex items-center justify-between py-2">
              <span className="text-sm text-slate-900">{p.name}</span>
              <span className="text-xs text-slate-500">
                {p.ownerId === user.id ? 'Owner' : 'Member'} · {p.status}
              </span>
            </li>
          ))}
        </ul>
      </div>
    </div>
  );
}
