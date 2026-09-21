import { apiClient } from '@/lib/api-client';
import type { Role, SeniorityLevel, Workspace } from '@/lib/types';

/** A user in the cross-workspace assignment roster. */
export interface WorkspaceUserEntry {
  id: string;
  name: string;
  email: string;
  role: Role;
  seniority: SeniorityLevel | null;
  workspaceId: string;
  workspace: { id: string; name: string } | null;
  workspaceMemberships: { workspace: { id: string; name: string } }[];
}

/** Workspaces for the switcher: all of them for admins, otherwise only the caller's. */
export async function fetchWorkspaces(): Promise<Workspace[]> {
  return apiClient.get('/workspaces').then((r) => r.data);
}

/**
 * Admin-only: every user across all workspaces (with their current
 * workspace) — the roster to pick from when assigning someone into a
 * workspace.
 */
export async function fetchAllWorkspaceUsers(): Promise<WorkspaceUserEntry[]> {
  return apiClient.get('/workspaces/users').then((r) => r.data);
}

/** Admin-only: create a new workspace. */
export async function createWorkspace(name: string): Promise<Workspace> {
  return apiClient.post('/workspaces', { name }).then((r) => r.data);
}

/** Admin-only: add a user to a workspace (they keep their other workspaces). */
export async function assignUserToWorkspace(
  workspaceId: string,
  userId: string,
): Promise<void> {
  await apiClient.post(`/workspaces/${workspaceId}/users`, { userId });
}

/** Admin-only: remove a user from a workspace (not their only one). */
export async function removeUserFromWorkspace(
  workspaceId: string,
  userId: string,
): Promise<void> {
  await apiClient.delete(`/workspaces/${workspaceId}/users/${userId}`);
}

/** Admin-only: delete an empty, non-default workspace. */
export async function deleteWorkspace(id: string): Promise<void> {
  await apiClient.delete(`/workspaces/${id}`);
}
