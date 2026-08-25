import { format, parseISO } from 'date-fns';

interface BarChartProps {
  data: { weekStart: string; value: number | null }[];
  valueSuffix?: string;
  barColor?: string;
}

export function BarChart({ data, valueSuffix = '', barColor = 'bg-slate-900' }: BarChartProps) {
  const max = Math.max(1, ...data.map((d) => d.value ?? 0));

  return (
    <div className="flex h-32 items-end gap-2">
      {data.map((d) => {
        const heightPct = d.value !== null ? Math.max(2, (d.value / max) * 100) : 0;
        return (
          <div key={d.weekStart} className="flex flex-1 flex-col items-center gap-1">
            <span className="text-[10px] font-medium text-slate-600">
              {d.value !== null ? `${d.value}${valueSuffix}` : '—'}
            </span>
            <div className="flex h-24 w-full items-end">
              <div
                className={`w-full rounded-t ${barColor} ${d.value === null ? 'opacity-10' : ''}`}
                style={{ height: `${heightPct}%` }}
              />
            </div>
            <span className="text-[9px] text-slate-400">
              {format(parseISO(d.weekStart), 'MMM d')}
            </span>
          </div>
        );
      })}
    </div>
  );
}
