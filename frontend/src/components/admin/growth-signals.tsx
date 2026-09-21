'use client';

import { useMutation } from '@tanstack/react-query';
import { fetchGrowthSignals } from '@/lib/reviews-api';
import { getErrorMessage } from '@/lib/error';
import { GrowthSignal } from '@/lib/types';
import { DEVELOPMENT_STAGE_LABELS, SENIORITY_LABELS } from '@/lib/user-ui';
import { format, parseISO } from 'date-fns';
import { Loader2, Sparkles, TrendingUp } from 'lucide-react';
import clsx from 'clsx';

const SIGNAL_LABELS: Record<GrowthSignal, string> = {
  READY_TO_ADVANCE: 'Ready to advance',
  ON_TRACK: 'On track',
  NEEDS_SUPPORT: 'Needs support',
};

const SIGNAL_STYLES: Record<GrowthSignal, string> = {
  READY_TO_ADVANCE: 'bg-emerald-100 text-emerald-700',
  ON_TRACK: 'bg-slate-100 text-slate-600',
  NEEDS_SUPPORT: 'bg-amber-100 text-amber-700',
};

// Generated on demand so it doesn't fire an LLM call on every page load.
export function GrowthSignals() {
  const mutation = useMutation({ mutationFn: fetchGrowthSignals });
  const data = mutation.data;

  return (
    <div className="rounded-lg border border-slate-200 bg-white p-4">
      <div className="mb-3 flex items-center justify-between">
        <h2 className="flex items-center gap-1.5 text-sm font-semibold text-slate-900">
          <TrendingUp className="h-4 w-4 text-violet-500" />
          Growth signals
        </h2>
        <button
          type="button"
          onClick={() => mutation.mutate()}
          disabled={mutation.isPending}
          className="flex items-center gap-1.5 rounded-md border border-slate-200 px-3 py-1.5 text-xs font-medium text-slate-600 hover:bg-slate-50 disabled:opacity-50"
        >
          {mutation.isPending ? (
            <Loader2 className="h-3.5 w-3.5 animate-spin" />
          ) : (
            <Sparkles className="h-3.5 w-3.5" />
          )}
          {data ? 'Regenerate' : 'Generate'}
        </button>
      </div>

      {!data && !mutation.isPending && !mutation.isError && (
        <p className="text-xs text-slate-400">
          Flags which interns and juniors look ready to move up a development stage, and who needs
          more support — based on throughput, blockers, and update cadence.
        </p>
      )}

      {mutation.isError && (
        <p className="text-sm text-red-600">
          {getErrorMessage(mutation.error, 'Failed to generate growth signals.')}
        </p>
      )}

      {data && data.members.length === 0 && (
        <p className="text-sm text-slate-400">
          No interns or juniors to assess. Set a person&apos;s seniority to Intern or Junior first.
        </p>
      )}

      {data && data.members.length > 0 && (
        <>
          <div className="space-y-2">
            {data.members.map((m) => (
              <div key={m.user.id} className="rounded-md border border-slate-100 p-3">
                <div className="flex items-center justify-between gap-2">
                  <div className="flex items-center gap-2">
                    <span className="text-sm font-medium text-slate-800">{m.user.name}</span>
                    {m.user.seniority && (
                      <span className="text-[11px] text-slate-400">
                        {SENIORITY_LABELS[m.user.seniority]}
                      </span>
                    )}
                    {m.user.developmentStage && (
                      <span className="text-[11px] text-slate-400">
                        · {DEVELOPMENT_STAGE_LABELS[m.user.developmentStage]}
                      </span>
                    )}
                  </div>
                  <span
                    className={clsx(
                      'rounded-full px-2 py-0.5 text-[11px] font-medium',
                      SIGNAL_STYLES[m.signal],
                    )}
                  >
                    {SIGNAL_LABELS[m.signal]}
                  </span>
                </div>
                <p className="mt-1 text-xs text-slate-600">{m.rationale}</p>
                <p className="mt-1 text-[11px] text-slate-400">
                  {m.stats.completedLast30} done/30d · {m.stats.activeCount} active ·{' '}
                  {m.stats.blockedCount} blocked · {m.stats.stalledCount} stalled ·{' '}
                  {m.stats.overdueCount} overdue · {m.stats.dailyUpdateCount} updates/14d
                </p>
              </div>
            ))}
          </div>
          <p className="mt-2 text-[10px] text-slate-400">
            AI suggestion — you still move the stage. Generated at{' '}
            {format(parseISO(data.generatedAt), 'MMM d, h:mm a')}
          </p>
        </>
      )}
    </div>
  );
}
