import { apiClient } from '@/lib/api-client';
import type {
  AiConnectionTestResult,
  AiSettings,
  AiSettingsUpdate,
} from '@/lib/types';

export async function fetchAiSettings(): Promise<AiSettings> {
  return apiClient.get('/settings/ai').then((r) => r.data);
}

export async function updateAiSettings(input: AiSettingsUpdate): Promise<AiSettings> {
  return apiClient.patch('/settings/ai', input).then((r) => r.data);
}

export async function resetAiSettings(): Promise<AiSettings> {
  return apiClient.delete('/settings/ai').then((r) => r.data);
}

export async function testAiConnection(
  input: AiSettingsUpdate,
): Promise<AiConnectionTestResult> {
  return apiClient.post('/settings/ai/test', input).then((r) => r.data);
}
