import { apiClient } from '@/lib/api-client';
import type { RebalanceSuggestion } from '@/lib/types';

export async function fetchRebalanceSuggestion(): Promise<RebalanceSuggestion> {
  return apiClient.get('/rebalance/suggestion').then((r) => r.data);
}
