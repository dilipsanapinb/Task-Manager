import { apiClient } from '@/lib/api-client';
import type { CycleTimeStats, VelocityStats } from '@/lib/types';

export async function fetchCycleTimeStats(): Promise<CycleTimeStats> {
  return apiClient.get('/analytics/cycle-time').then((r) => r.data);
}

export async function fetchVelocity(): Promise<VelocityStats> {
  return apiClient.get('/analytics/velocity').then((r) => r.data);
}
