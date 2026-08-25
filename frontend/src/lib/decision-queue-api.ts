import { apiClient } from '@/lib/api-client';
import type { DecisionQueueItem } from '@/lib/types';

export async function fetchDecisionQueue(): Promise<{ items: DecisionQueueItem[] }> {
  return apiClient.get('/decision-queue').then((r) => r.data);
}
