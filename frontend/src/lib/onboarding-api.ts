import { apiClient } from '@/lib/api-client';
import type { Task } from '@/lib/types';

/**
 * Admin/manager: provision the structured product-exploration onboarding
 * exercise for a user, as a trackable task assigned to them.
 */
export async function provisionOnboarding(userId: string): Promise<Task> {
  return apiClient.post('/onboarding/provision', { userId }).then((r) => r.data);
}
