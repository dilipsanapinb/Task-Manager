'use client';

import { useMutation } from '@tanstack/react-query';
import { fetchProjectHealth } from '@/lib/projects-api';
import { getErrorMessage } from '@/lib/error';
import { HealthStatus } from '@/lib/types';
import { Loader2, Sparkles } from 'lucide-react';
import clsx from 'clsx';

const STATUS_STYLES: Record<HealthStatus, string> = {
  ON_TRACK: 'bg-green-100 text-green-700',
  AT_RISK: 'bg-amber-100 text-amber-700',
  OFF_TRACK: 'bg-red-100 text-red-700',
};

const STATUS_LABELS: Record<HealthStatus, string> = {
  ON_TRACK: 'On track',
  AT_RISK: 'At risk',
  OFF_TRACK: 'Off track',
};

interface ProjectHealthPanelProps {
  projectId: string;
}

export function ProjectHealthPanel({ projectId }: ProjectHealthPanelProps) {
  const healthMutation = useMutation({
    mutationFn: () => fetchProjectHealth(projectId),
  });
  const data = healthMutation.data;

  return (
    <div>
      <div className="mb-2 flex items-center justify-between">
        <h3 className="text-xs font-semibold uppercase tracking-wide text-slate-500">Health</h3>
        <button
          type="button"
          onClick={() => healthMutation.mutate()}
          disabled={healthMutation.isPending}
          className="flex items-center gap-1.5 rounded-md bg-slate-100 px-2.5 py-1 text-xs font-medium text-slate-700 hover:bg-slate-200 disabled:opacity-50"
        >
          {healthMutation.isPending ? (
            <Loader2 className="h-3.5 w-3.5 animate-spin" />
          ) : (
            <Sparkles className="h-3.5 w-3.5 text-violet-500" />
          )}
          {data ? 'Refresh' : 'Check health'}
        </button>
      </div>

      {healthMutation.isError && (
        <p className="text-xs text-red-600">
          {getErrorMessage(healthMutation.error, 'Failed to compute health.')}
        </p>
      )}

      {data && (
        <div className="rounded-md border border-slate-200 p-3">
          <div className="mb-2 flex items-center gap-2">
            <span className={clsx('rounded-full px-2 py-0.5 text-xs font-medium', STATUS_STYLES[data.status])}>
              {STATUS_LABELS[data.status]}
            </span>
            <span className="text-sm font-semibold text-slate-900">{data.score}/100</span>
          </div>
          <p className="text-xs text-slate-600">{data.verdict}</p>
          {data.signals.activeTaskCount > 0 && (
            <div className="mt-2 flex flex-wrap gap-2 text-[10px] text-slate-500">
              <span>{data.signals.overduePct}% overdue</span>
              <span>{data.signals.blockedPct}% blocked</span>
              <span>{data.signals.stalePct}% stalled</span>
              <span>Velocity: {data.signals.velocityTrend.toLowerCase()}</span>
            </div>
          )}
        </div>
      )}
    </div>
  );
}
