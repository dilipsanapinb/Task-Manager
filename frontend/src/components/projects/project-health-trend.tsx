'use client';

import { useQuery } from '@tanstack/react-query';
import { fetchProjectHealthTrend } from '@/lib/projects-api';
import { getErrorMessage } from '@/lib/error';
import { HealthStatus } from '@/lib/types';
import { format, parseISO } from 'date-fns';
import { TrendingDown } from 'lucide-react';
import clsx from 'clsx';

const BAR_COLOR_BY_STATUS: Record<HealthStatus, string> = {
  ON_TRACK: 'bg-green-500',
  AT_RISK: 'bg-amber-500',
  OFF_TRACK: 'bg-red-500',
};

interface ProjectHealthTrendProps {
  projectId: string;
}

export function ProjectHealthTrend({ projectId }: ProjectHealthTrendProps) {
  const trendQuery = useQuery({
    queryKey: ['project-health-trend', projectId],
    queryFn: () => fetchProjectHealthTrend(projectId),
  });
  const data = trendQuery.data;

  return (
    <div>
      <div className="mb-2 flex items-center justify-between">
        <h3 className="text-xs font-semibold uppercase tracking-wide text-slate-500">
          Health trend
        </h3>
        {data?.declining && (
          <span className="flex items-center gap-1 rounded-full bg-red-100 px-2 py-0.5 text-[11px] font-medium text-red-700">
            <TrendingDown className="h-3 w-3" /> Declining ({data.delta})
          </span>
        )}
      </div>

      {trendQuery.isLoading && <p className="text-xs text-slate-400">Loading trend...</p>}
      {trendQuery.isError && (
        <p className="text-xs text-red-600">
          {getErrorMessage(trendQuery.error, 'Failed to load health trend.')}
        </p>
      )}

      {data && data.points.length === 0 && (
        <p className="text-xs text-slate-400">
          No snapshots yet — one is recorded whenever health is checked, and daily automatically.
        </p>
      )}

      {data && data.points.length > 0 && (
        <div className="flex h-10 items-end gap-1">
          {data.points.map((point) => (
            <div
              key={point.date}
              title={`${format(parseISO(point.date), 'MMM d')}: ${point.score}/100 (${point.status})`}
              className={clsx('w-3 rounded-sm', BAR_COLOR_BY_STATUS[point.status])}
              style={{ height: `${Math.max(4, (point.score / 100) * 40)}px` }}
            />
          ))}
        </div>
      )}
    </div>
  );
}
