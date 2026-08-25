import { apiClient } from '@/lib/api-client';
import type { ProjectHealth, ProjectHealthTrend } from '@/lib/types';

export async function fetchProjectHealth(projectId: string): Promise<ProjectHealth> {
  return apiClient.get(`/projects/${projectId}/health`).then((r) => r.data);
}

export async function fetchProjectHealthTrend(projectId: string): Promise<ProjectHealthTrend> {
  return apiClient.get(`/projects/${projectId}/health-trend`).then((r) => r.data);
}
