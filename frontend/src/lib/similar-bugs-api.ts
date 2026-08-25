import { apiClient } from '@/lib/api-client';
import type { SimilarBugsResult } from '@/lib/types';

export async function fetchSimilarBugs(
  title: string,
  description?: string,
): Promise<SimilarBugsResult> {
  return apiClient
    .get('/ai/similar-bugs', { params: { title, description } })
    .then((r) => r.data);
}
