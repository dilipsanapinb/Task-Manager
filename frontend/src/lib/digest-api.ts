import { apiClient } from '@/lib/api-client';
import type { DailyDigest } from '@/lib/types';

export async function fetchTodayDigest(force?: boolean): Promise<DailyDigest> {
  return apiClient
    .get('/digest/today', { params: force ? { force: 'true' } : undefined })
    .then((r) => r.data);
}
