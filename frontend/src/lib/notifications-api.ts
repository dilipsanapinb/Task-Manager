import { apiClient } from '@/lib/api-client';
import type { Notification } from '@/lib/types';

export async function fetchNotifications(unreadOnly?: boolean): Promise<Notification[]> {
  return apiClient
    .get('/notifications', { params: unreadOnly ? { unreadOnly: 'true' } : undefined })
    .then((r) => r.data);
}

export async function fetchUnreadCount(): Promise<number> {
  return apiClient.get('/notifications/unread-count').then((r) => r.data.count);
}

export async function markNotificationRead(id: string): Promise<Notification> {
  return apiClient.patch(`/notifications/${id}/read`).then((r) => r.data);
}

export async function markAllNotificationsRead(): Promise<void> {
  await apiClient.patch('/notifications/read-all');
}
