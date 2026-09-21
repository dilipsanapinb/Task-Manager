import { apiClient } from '@/lib/api-client';
import type { DevelopmentStage, Role, SeniorityLevel, User } from '@/lib/types';

export async function fetchUsers(): Promise<User[]> {
  return apiClient.get('/users').then((r) => r.data);
}

/** Admin-only: create a user with a chosen role. */
export async function createUser(input: {
  name: string;
  email: string;
  password: string;
  role: Role;
  customRoleId?: string | null;
  seniority?: SeniorityLevel | null;
  developmentStage?: DevelopmentStage | null;
  managerId?: string | null;
  workspaceId?: string | null;
}): Promise<User> {
  return apiClient.post('/users', input).then((r) => r.data);
}

/** Admin-only: update a user's name, role, seniority, manager and/or active status. */
export async function updateUser(
  id: string,
  input: {
    name?: string;
    role?: Role;
    customRoleId?: string | null;
    seniority?: SeniorityLevel | null;
    developmentStage?: DevelopmentStage | null;
    managerId?: string | null;
    isActive?: boolean;
    workspaceId?: string | null;
  },
): Promise<User> {
  return apiClient.patch(`/users/${id}`, input).then((r) => r.data);
}

/** Soft-delete: deactivates the user (blocks login, drops them from manager views). */
export async function deactivateUser(id: string): Promise<User> {
  return apiClient.delete(`/users/${id}`).then((r) => r.data);
}

/**
 * Admin-only: set a new password for any user, without needing their current
 * one. Used to help a locked-out user regain access.
 */
export async function resetUserPassword(id: string, newPassword: string): Promise<void> {
  await apiClient.post(`/users/${id}/reset-password`, { newPassword });
}
