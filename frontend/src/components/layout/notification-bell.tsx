'use client';

import { useState } from 'react';
import { useRouter } from 'next/navigation';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import {
  fetchNotifications,
  fetchUnreadCount,
  markAllNotificationsRead,
  markNotificationRead,
} from '@/lib/notifications-api';
import type { Notification, NotificationType } from '@/lib/types';
import { formatDistanceToNow, parseISO } from 'date-fns';
import {
  AlertTriangle,
  AtSign,
  Bell,
  CheckCheck,
  Clock,
  MessageSquare,
  Newspaper,
  UserPlus,
} from 'lucide-react';
import clsx from 'clsx';

const ICON_BY_TYPE: Record<NotificationType, React.ComponentType<{ className?: string }>> = {
  TASK_ASSIGNED: UserPlus,
  STATUS_CHANGED: Bell,
  BLOCKER_RAISED: AlertTriangle,
  BLOCKER_STALE: AlertTriangle,
  TASK_OVERDUE: AlertTriangle,
  COMMENT_ADDED: MessageSquare,
  MENTIONED: AtSign,
  NUDGE: Clock,
  DIGEST_READY: Newspaper,
  ESCALATED: AlertTriangle,
};

export function NotificationBell() {
  const router = useRouter();
  const queryClient = useQueryClient();
  const [open, setOpen] = useState(false);

  const unreadCountQuery = useQuery({
    queryKey: ['notifications', 'unread-count'],
    queryFn: fetchUnreadCount,
    refetchInterval: 60_000,
  });

  const notificationsQuery = useQuery({
    queryKey: ['notifications', 'list'],
    queryFn: () => fetchNotifications(),
    enabled: open,
  });

  const markReadMutation = useMutation({
    mutationFn: markNotificationRead,
    onSuccess: () => {
      queryClient.invalidateQueries({ queryKey: ['notifications'] });
    },
  });

  const markAllReadMutation = useMutation({
    mutationFn: markAllNotificationsRead,
    onSuccess: () => {
      queryClient.invalidateQueries({ queryKey: ['notifications'] });
    },
  });

  const handleClick = (notification: Notification) => {
    if (!notification.isRead) {
      markReadMutation.mutate(notification.id);
    }
    if (notification.relatedTaskId) {
      setOpen(false);
      router.push(`/tasks?taskId=${notification.relatedTaskId}`);
    } else if (notification.type === 'DIGEST_READY') {
      setOpen(false);
      router.push('/admin');
    }
  };

  const unreadCount = unreadCountQuery.data ?? 0;

  return (
    <div className="relative">
      <button
        type="button"
        onClick={() => setOpen((v) => !v)}
        className="relative flex h-9 w-9 items-center justify-center rounded-md text-slate-500 hover:bg-slate-100 hover:text-slate-700"
        aria-label="Notifications"
      >
        <Bell className="h-5 w-5" />
        {unreadCount > 0 && (
          <span className="absolute -right-0.5 -top-0.5 flex h-4 min-w-4 items-center justify-center rounded-full bg-red-500 px-1 text-[10px] font-semibold text-white">
            {unreadCount > 9 ? '9+' : unreadCount}
          </span>
        )}
      </button>

      {open && (
        <>
          <div className="fixed inset-0 z-40" onClick={() => setOpen(false)} />
          <div className="absolute left-full top-0 z-50 ml-2 w-80 rounded-lg border border-slate-200 bg-white shadow-lg">
            <div className="flex items-center justify-between border-b border-slate-100 px-3 py-2">
              <span className="text-sm font-semibold text-slate-900">Notifications</span>
              {unreadCount > 0 && (
                <button
                  type="button"
                  onClick={() => markAllReadMutation.mutate()}
                  className="flex items-center gap-1 text-xs font-medium text-slate-500 hover:text-slate-700"
                >
                  <CheckCheck className="h-3.5 w-3.5" /> Mark all read
                </button>
              )}
            </div>

            <div className="max-h-96 overflow-y-auto">
              {notificationsQuery.isLoading && (
                <p className="px-3 py-4 text-center text-xs text-slate-400">Loading...</p>
              )}
              {notificationsQuery.data?.length === 0 && (
                <p className="px-3 py-8 text-center text-xs text-slate-400">
                  No notifications yet.
                </p>
              )}
              {notificationsQuery.data?.map((n) => {
                const Icon = ICON_BY_TYPE[n.type];
                return (
                  <button
                    key={n.id}
                    type="button"
                    onClick={() => handleClick(n)}
                    className={clsx(
                      'flex w-full items-start gap-2.5 border-b border-slate-50 px-3 py-2.5 text-left hover:bg-slate-50',
                      !n.isRead && 'bg-violet-50/50',
                    )}
                  >
                    <Icon
                      className={clsx(
                        'mt-0.5 h-4 w-4 shrink-0',
                        n.type.startsWith('BLOCKER') ||
                          n.type === 'TASK_OVERDUE' ||
                          n.type === 'NUDGE' ||
                          n.type === 'ESCALATED'
                          ? 'text-red-500'
                          : 'text-slate-400',
                      )}
                    />
                    <div className="min-w-0 flex-1">
                      <p
                        className={clsx(
                          'text-xs',
                          n.isRead ? 'text-slate-600' : 'font-medium text-slate-900',
                        )}
                      >
                        {n.message}
                      </p>
                      <p className="mt-0.5 text-[10px] text-slate-400">
                        {formatDistanceToNow(parseISO(n.createdAt), { addSuffix: true })}
                      </p>
                    </div>
                    {!n.isRead && (
                      <span className="mt-1 h-1.5 w-1.5 shrink-0 rounded-full bg-violet-500" />
                    )}
                  </button>
                );
              })}
            </div>
          </div>
        </>
      )}
    </div>
  );
}
