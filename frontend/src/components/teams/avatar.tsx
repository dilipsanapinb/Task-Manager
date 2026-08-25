import clsx from 'clsx';

interface AvatarProps {
  name: string;
  avatarUrl?: string | null;
  className?: string;
}

export function Avatar({ name, avatarUrl, className }: AvatarProps) {
  if (avatarUrl) {
    // avatarUrl is already an absolute URL by the time it's stored (see
    // uploadAvatar() in lib/uploads-api.ts) — no further resolution needed.
    return (
      // eslint-disable-next-line @next/next/no-img-element
      <img
        src={avatarUrl}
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
