'use client';

import { useMutation } from '@tanstack/react-query';
import { fetchWeeklyReview } from '@/lib/reviews-api';
import { getErrorMessage } from '@/lib/error';
import { renderMarkdownSafely } from '@/lib/markdown';
import { format, parseISO } from 'date-fns';
import { CalendarDays, Loader2, Sparkles } from 'lucide-react';
import clsx from 'clsx';

function SignalChip({ label, count, tone }: { label: string; count: number; tone?: 'red' }) {
  return (
    <span
      className={clsx(
        'rounded-full px-2.5 py-1 text-xs font-medium',
        tone === 'red' && count > 0 ? 'bg-red-100 text-red-700' : 'bg-slate-100 text-slate-500',
      )}
    >
      {label}: {count}
    </span>
  );
}

// AI weekly review is generated on demand (not pre-computed) so it doesn't
// fire an LLM call on every admin page load.
export function WeeklyReview() {
  const mutation = useMutation({ mutationFn: fetchWeeklyReview });
  const data = mutation.data;

  return (
    <div className="rounded-lg border border-slate-200 bg-white p-4">
      <div className="mb-3 flex items-center justify-between">
        <h2 className="flex items-center gap-1.5 text-sm font-semibold text-slate-900">
          <CalendarDays className="h-4 w-4 text-violet-500" />
          Weekly review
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
          Generate an AI summary of the last 7 days — what shipped, what&apos;s at risk, and who
          needs attention.
        </p>
      )}

      {mutation.isError && (
        <p className="text-sm text-red-600">
          {getErrorMessage(mutation.error, 'Failed to generate the weekly review.')}
        </p>
      )}

      {data && (
        <>
          <div className="mb-3 flex flex-wrap gap-2">
            <SignalChip label="Completed" count={data.signals.completedCount} />
            <SignalChip label="Still blocked" count={data.signals.stillBlockedCount} tone="red" />
            <SignalChip label="Overdue" count={data.signals.overdueCount} tone="red" />
            <SignalChip label="Members" count={data.signals.memberCount} />
          </div>
          <div
            className="markdown-prose rounded-md bg-slate-50 p-4"
            dangerouslySetInnerHTML={{ __html: renderMarkdownSafely(data.review) }}
          />
          <p className="mt-2 text-[10px] text-slate-400">
            Generated at {format(parseISO(data.generatedAt), 'MMM d, h:mm a')}
          </p>
        </>
      )}
    </div>
  );
}
