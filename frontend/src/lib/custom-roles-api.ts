import { apiClient } from '@/lib/api-client';
import type { CustomRole, Role } from '@/lib/types';

export async function fetchCustomRoles(): Promise<CustomRole[]> {
  return apiClient.get('/custom-roles').then((r) => r.data);
}

/** Admin-only: create a named role that inherits an existing permission tier. */
export async function createCustomRole(input: { name: string; tier: Role }): Promise<CustomRole> {
  return apiClient.post('/custom-roles', input).then((r) => r.data);
}

/** Admin-only: rename a custom role and/or change the tier it inherits from. */
export async function updateCustomRole(
  id: string,
  input: { name?: string; tier?: Role },
): Promise<CustomRole> {
  return apiClient.patch(`/custom-roles/${id}`, input).then((r) => r.data);
}

/** Admin-only: delete a custom role. Users holding it keep their current permission tier. */
export async function deleteCustomRole(id: string): Promise<void> {
  return apiClient.delete(`/custom-roles/${id}`).then((r) => r.data);
}
