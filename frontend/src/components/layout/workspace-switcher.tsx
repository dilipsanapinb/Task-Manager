'use client';

import { useEffect } from 'react';
import { useQuery, useQueryClient } from '@tanstack/react-query';
import { useAuthStore } from '@/store/auth-store';
import { useWorkspaceStore } from '@/store/workspace-store';
import { Role } from '@/lib/types';
import { fetchWorkspaces } from '@/lib/workspaces-api';

/**
 * Workspace switcher. Admins can switch into any workspace; everyone else
 * into the workspaces they're a member of (GET /workspaces already returns
 * only those), so it renders nothing for someone with a single workspace.
 * Switching invalidates every query so they refetch
 * against the newly-scoped workspace. We deliberately avoid a full page
 * reload: reloading races the zustand persist write to localStorage, so the
 * request could fire with the previous workspace id still in storage.
 */
export function WorkspaceSwitcher() {
  const user = useAuthStore((s) => s.user);
  const currentWorkspaceId = useWorkspaceStore((s) => s.currentWorkspaceId);
  const setCurrentWorkspaceId = useWorkspaceStore((s) => s.setCurrentWorkspaceId);
  const queryClient = useQueryClient();

  const isAdmin = user?.role === Role.ADMIN;

  const workspacesQuery = useQuery({
    queryKey: ['workspaces'],
    queryFn: fetchWorkspaces,
    enabled: !!user,
  });

  const workspaces = workspacesQuery.data ?? [];
  const homeWorkspaceId = user?.workspaceId ?? '';

  // A stored selection the user no longer has access to (e.g. they were
  // removed from that workspace) — the backend already falls back to home,
  // so drop the stale override to keep the UI in sync with it.
  useEffect(() => {
    if (
      currentWorkspaceId &&
      workspacesQuery.isSuccess &&
      !workspaces.some((ws) => ws.id === currentWorkspaceId)
    ) {
      setCurrentWorkspaceId(null);
      void queryClient.invalidateQueries();
    }
  }, [currentWorkspaceId, workspacesQuery.isSuccess, workspaces, setCurrentWorkspaceId, queryClient]);

  if (!isAdmin && workspaces.length < 2) return null;

  const selected = currentWorkspaceId ?? homeWorkspaceId;

  return (
    <div className="px-3 pb-2">
      <label className="mb-1 block text-[10px] font-semibold uppercase tracking-wide text-slate-400">
        Workspace
      </label>
      <select
        value={selected}
        onChange={(e) => {
          const value = e.target.value;
          // Selecting your home workspace clears the override.
          setCurrentWorkspaceId(value === homeWorkspaceId ? null : value);
          // Refetch everything against the newly-selected workspace. The
          // workspace store writes synchronously to its in-memory value, so
          // the next request already carries the correct X-Workspace-Id.
          void queryClient.invalidateQueries();
        }}
        className="w-full rounded-md border border-slate-200 bg-white px-2 py-1.5 text-sm text-slate-700"
      >
        {workspaces.map((ws) => (
          <option key={ws.id} value={ws.id}>
            {ws.name}
            {ws.id === homeWorkspaceId ? ' (home)' : ''}
          </option>
        ))}
      </select>
    </div>
  );
}
