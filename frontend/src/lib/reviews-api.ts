import { apiClient } from '@/lib/api-client';
import type { GrowthSignalsResult, OneOnOneSheet, WeeklyReview } from '@/lib/types';

/** Admin/manager: AI weekly team review over the last 7 days. */
export async function fetchWeeklyReview(): Promise<WeeklyReview> {
  return apiClient.get('/briefing/weekly').then((r) => r.data);
}

/** Admin/manager: AI 1:1 prep sheet for a specific report. */
export async function fetchOneOnOne(userId: string): Promise<OneOnOneSheet> {
  return apiClient.get(`/briefing/one-on-one/${userId}`).then((r) => r.data);
}

/** Admin/manager: AI growth / "ready to level up" signals for interns & juniors. */
export async function fetchGrowthSignals(): Promise<GrowthSignalsResult> {
  return apiClient.get('/briefing/growth-signals').then((r) => r.data);
}
