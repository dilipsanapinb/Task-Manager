import { apiClient } from '@/lib/api-client';

export interface UploadedScreenshot {
  id: string;
  url: string;
}

/**
 * The upload endpoint returns a backend-relative path (`/uploads/:id`). We
 * store it as a host-relative URL (`/api/uploads/:id`) — NOT an absolute
 * `http://<host>:5001/...` — so it renders against whatever origin the viewer
 * loaded the app from. Combined with the `/api/*` rewrite in next.config.ts
 * (which proxies to the backend), the same stored URL works on localhost, over
 * the LAN/Wi-Fi IP, and after the host's DHCP address changes. Baking an
 * absolute host here is exactly what broke screenshots across devices before.
 */
function toRelativeUploadUrl(backendPath: string): string {
  return `/api${backendPath}`;
}

export async function uploadScreenshot(file: File): Promise<UploadedScreenshot> {
  const formData = new FormData();
  formData.append('file', file);
  const { data } = await apiClient.post<{ id: string; url: string }>(
    '/uploads/screenshots',
    formData,
  );
  return { id: data.id, url: toRelativeUploadUrl(data.url) };
}

export async function uploadAvatar(file: File): Promise<UploadedScreenshot> {
  const formData = new FormData();
  formData.append('file', file);
  const { data } = await apiClient.post<{ id: string; url: string }>(
    '/uploads/avatars',
    formData,
  );
  return { id: data.id, url: toRelativeUploadUrl(data.url) };
}
