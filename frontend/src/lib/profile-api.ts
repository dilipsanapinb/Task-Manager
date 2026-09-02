import { apiClient } from '@/lib/api-client';
import type { User } from '@/lib/types';

/** Self-service profile edit — name, avatar and skills only, never role/isActive/managerId. */
export async function updateOwnProfile(input: {
  name?: string;
  avatarUrl?: string | null;
  skills?: string[];
}): Promise<User> {
  return apiClient.patch('/users/me', input).then((r) => r.data);
}

export async function changePassword(input: {
  currentPassword: string;
  newPassword: string;
}): Promise<void> {
  await apiClient.post('/auth/change-password', input);
}
