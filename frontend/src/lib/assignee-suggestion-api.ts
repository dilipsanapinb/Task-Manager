import { apiClient } from '@/lib/api-client';
import type { AssigneeSuggestion, BugSeverity, Priority, TaskType } from '@/lib/types';

export async function fetchAssigneeSuggestion(
  type?: TaskType,
  priority?: Priority,
  severity?: BugSeverity,
): Promise<AssigneeSuggestion> {
  return apiClient
    .get('/tasks/suggest-assignee', { params: { type, priority, severity } })
    .then((r) => r.data);
}
