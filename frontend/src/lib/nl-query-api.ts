import { apiClient } from '@/lib/api-client';
import type { NlQueryResult } from '@/lib/types';

export async function askQuestion(question: string): Promise<NlQueryResult> {
  return apiClient.post('/nl-query', { question }).then((r) => r.data);
}
