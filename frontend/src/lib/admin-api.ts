import { apiClient } from '@/lib/api-client';
import type {
  AdminDashboardSummary,
  AdminOverviewRange,
  AdminTaskOverview,
  PersonBlockers,
  TeamProgress,
} from '@/lib/types';

export async function fetchAdminDashboardSummary(): Promise<AdminDashboardSummary> {
  return apiClient.get('/dashboard/admin').then((r) => r.data);
}

export async function fetchTeamProgress(): Promise<TeamProgress[]> {
  return apiClient.get('/dashboard/admin/teams').then((r) => r.data);
}

export async function fetchBlockers(): Promise<PersonBlockers[]> {
  return apiClient.get('/dashboard/admin/blockers').then((r) => r.data);
}

export async function fetchAdminTaskOverview(
  range: AdminOverviewRange,
): Promise<AdminTaskOverview> {
  return apiClient.get('/dashboard/admin/tasks', { params: { range } }).then((r) => r.data);
}
