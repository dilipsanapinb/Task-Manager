import clsx from 'clsx';

interface StatTileProps {
  label: string;
  value: number;
  tone?: 'default' | 'amber' | 'red';
}

export function StatTile({ label, value, tone = 'default' }: StatTileProps) {
  return (
    <div className="rounded-lg border border-slate-200 bg-white p-4 shadow-sm">
      <p className="text-xs font-medium uppercase tracking-wide text-slate-500">{label}</p>
      <p
        className={clsx('mt-1 text-2xl font-semibold', {
          'text-slate-900': tone === 'default',
          'text-amber-600': tone === 'amber',
          'text-red-600': tone === 'red',
        })}
      >
        {value}
      </p>
    </div>
  );
}
