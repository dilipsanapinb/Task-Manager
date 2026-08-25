import { apiClient } from '@/lib/api-client';
import type { DailyBriefing } from '@/lib/types';

export async function fetchBriefing(): Promise<DailyBriefing> {
  return apiClient.get('/briefing').then((r) => r.data);
}
