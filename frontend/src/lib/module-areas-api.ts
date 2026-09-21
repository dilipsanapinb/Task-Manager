import { apiClient } from '@/lib/api-client';
import type { ModuleArea } from '@/lib/types';

export async function fetchModuleAreas(): Promise<ModuleArea[]> {
  return apiClient.get('/module-areas').then((r) => r.data);
}

export interface ModuleAreaInput {
  name: string;
  description?: string | null;
  ownerId?: string | null;
  projectId?: string | null;
  memberIds?: string[];
}

export async function createModuleArea(input: ModuleAreaInput): Promise<ModuleArea> {
  return apiClient.post('/module-areas', input).then((r) => r.data);
}

export async function updateModuleArea(
  id: string,
  input: Partial<ModuleAreaInput>,
): Promise<ModuleArea> {
  return apiClient.patch(`/module-areas/${id}`, input).then((r) => r.data);
}

export async function deleteModuleArea(id: string): Promise<void> {
  await apiClient.delete(`/module-areas/${id}`);
}
