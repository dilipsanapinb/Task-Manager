'use client';

import Link from 'next/link';
import { usePathname } from 'next/navigation';
import { useAuthStore } from '@/store/auth-store';
import { Role } from '@/lib/types';
import { NotificationBell } from '@/components/layout/notification-bell';
import { WorkspaceSwitcher } from '@/components/layout/workspace-switcher';
import clsx from 'clsx';

const NAV_ITEMS: { href: string; label: string; roles: Role[] | null }[] = [
  { href: '/dashboard', label: 'Dashboard', roles: null },
  { href: '/daily-updates', label: 'Daily Updates', roles: null },
  { href: '/tasks', label: 'Tasks', roles: null },
  { href: '/meeting-notes', label: 'Meeting Notes', roles: null },
  { href: '/projects', label: 'Projects', roles: null },
  { href: '/teams', label: 'Teams', roles: [Role.ADMIN, Role.TEAM_LEAD] },
  { href: '/ownership', label: 'Ownership', roles: null },
  { href: '/admin', label: 'Admin Overview', roles: [Role.ADMIN, Role.TEAM_LEAD] },
  { href: '/ask', label: 'Ask your data', roles: [Role.ADMIN] },
  { href: '/settings', label: 'Settings', roles: [Role.ADMIN] },
];

export function Sidebar() {
  const pathname = usePathname();
  const user = useAuthStore((s) => s.user);
  const logout = useAuthStore((s) => s.logout);

  return (
    <aside className="flex h-full w-60 flex-col border-r border-slate-200 bg-white">
      <div className="flex items-center justify-between px-5 py-5">
        <span className="text-lg font-semibold tracking-tight text-slate-900">TeamPulse</span>
        <NotificationBell />
      </div>
      <nav className="flex-1 space-y-1 px-3">
        {NAV_ITEMS.filter((item) => !item.roles || (user && item.roles.includes(user.role))).map(
          (item) => (
            <Link
              key={item.href}
              href={item.href}
              className={clsx(
                'block rounded-md px-3 py-2 text-sm font-medium transition-colors',
                pathname?.startsWith(item.href)
                  ? 'bg-slate-900 text-white'
                  : 'text-slate-600 hover:bg-slate-100',
              )}
            >
              {item.label}
            </Link>
          ),
        )}
      </nav>
      <div className="border-t border-slate-200 pt-2">
        <WorkspaceSwitcher />
      </div>
      <div className="border-t border-slate-200 p-3">
        <Link
          href="/profile"
          className={clsx(
            'mb-2 block rounded-md px-2 py-1.5 text-sm transition-colors',
            pathname?.startsWith('/profile') ? 'bg-slate-900' : 'hover:bg-slate-100',
          )}
        >
          <div
            className={clsx(
              'font-medium',
              pathname?.startsWith('/profile') ? 'text-white' : 'text-slate-900',
            )}
          >
            {user?.name}
          </div>
          <div
            className={clsx(
              'text-xs',
              pathname?.startsWith('/profile') ? 'text-slate-300' : 'text-slate-500',
            )}
          >
            {user?.role}
          </div>
        </Link>
        <button
          onClick={logout}
          className="w-full rounded-md px-3 py-2 text-left text-sm font-medium text-slate-600 hover:bg-slate-100"
        >
          Log out
        </button>
      </div>
    </aside>
  );
}
