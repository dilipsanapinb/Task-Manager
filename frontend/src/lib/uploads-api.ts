import { apiClient, resolveApiBaseUrl } from '@/lib/api-client';

export interface UploadedScreenshot {
  id: string;
  url: string;
}

/**
 * The upload endpoint returns a relative path (`/uploads/:id`) — resolved
 * here to an absolute URL because it gets embedded directly into markdown
 * (`![](url)`) and rendered via `dangerouslySetInnerHTML`, which never goes
 * through apiClient's baseURL/axios config.
 */
export async function uploadScreenshot(file: File): Promise<UploadedScreenshot> {
  const formData = new FormData();
  formData.append('file', file);
  const { data } = await apiClient.post<{ id: string; url: string }>(
    '/uploads/screenshots',
    formData,
  );
  return { id: data.id, url: `${resolveApiBaseUrl()}${data.url}` };
}

export async function uploadAvatar(file: File): Promise<UploadedScreenshot> {
  const formData = new FormData();
  formData.append('file', file);
  const { data } = await apiClient.post<{ id: string; url: string }>(
    '/uploads/avatars',
    formData,
  );
  return { id: data.id, url: `${resolveApiBaseUrl()}${data.url}` };
}
