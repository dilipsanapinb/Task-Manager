import { apiClient } from '@/lib/api-client';
import type { DailyUpdate, MyDailyUpdate, StandupResult, TeamUpdateEntry } from '@/lib/types';

export async function upsertDailyUpdate(text: string, date?: string): Promise<DailyUpdate> {
  return apiClient.post('/daily-updates', { text, date }).then((r) => r.data);
}

export async function fetchMyDailyUpdate(date?: string): Promise<MyDailyUpdate> {
  return apiClient.get('/daily-updates/me', { params: { date } }).then((r) => r.data);
}

export async function fetchTeamDailyUpdates(date?: string): Promise<TeamUpdateEntry[]> {
  return apiClient.get('/daily-updates', { params: { date } }).then((r) => r.data);
}

export async function fetchStandup(date?: string): Promise<StandupResult> {
  return apiClient.get('/daily-updates/standup', { params: { date } }).then((r) => r.data);
}
