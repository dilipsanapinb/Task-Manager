import clsx from 'clsx';

interface WorkloadBarProps {
  score: number;
  max: number;
}

export function WorkloadBar({ score, max }: WorkloadBarProps) {
  const pct = max > 0 ? Math.min(100, Math.round((score / max) * 100)) : 0;
  const tone =
    score >= max * 0.75 ? 'bg-red-500' : score >= max * 0.4 ? 'bg-amber-500' : 'bg-slate-900';

  return (
    <div className="flex items-center gap-2">
      <div className="h-2 w-24 overflow-hidden rounded-full bg-slate-100">
        <div className={clsx('h-full rounded-full', tone)} style={{ width: `${pct}%` }} />
      </div>
      <span className="w-8 text-right text-xs font-medium text-slate-600">{score}</span>
    </div>
  );
}
