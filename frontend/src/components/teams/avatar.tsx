import clsx from 'clsx';
import { normalizeUploadUrls } from '@/lib/upload-url';

interface AvatarProps {
  name: string;
  avatarUrl?: string | null;
  className?: string;
}

export function Avatar({ name, avatarUrl, className }: AvatarProps) {
  if (avatarUrl) {
    // avatarUrl is stored host-relative ("/api/uploads/:id") and resolves
    // against the viewer's current origin via the next.config.ts /api proxy.
    // normalizeUploadUrls also repairs any legacy value that still has an
    // absolute host baked in, so avatars render across devices / IP changes.
    return (
      // eslint-disable-next-line @next/next/no-img-element
      <img
        src={normalizeUploadUrls(avatarUrl)}
        alt={name}
        title={name}
        className={clsx('shrink-0 rounded-full object-cover', className)}
      />
    );
  }

  const initials = name
    .split(' ')
    .filter(Boolean)
    .map((part) => part[0])
    .slice(0, 2)
    .join('')
    .toUpperCase();

  return (
    <div
      className={clsx(
        'flex shrink-0 items-center justify-center rounded-full bg-slate-200 font-medium text-slate-600',
        className,
      )}
      title={name}
    >
      {initials || '?'}
    </div>
  );
}
