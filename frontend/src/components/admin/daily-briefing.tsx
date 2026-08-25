'use client';

import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { fetchTodayDigest } from '@/lib/digest-api';
import { getErrorMessage } from '@/lib/error';
import { renderMarkdownSafely } from '@/lib/markdown';
import { format, parseISO } from 'date-fns';
import { Loader2, RefreshCw, Sparkles } from 'lucide-react';
import clsx from 'clsx';

function SignalChip({ label, count }: { label: string; count: number }) {
  return (
    <span
      className={clsx(
        'rounded-full px-2.5 py-1 text-xs font-medium',
        count > 0 ? 'bg-red-100 text-red-700' : 'bg-slate-100 text-slate-400',
      )}
    >
      {label}: {count}
    </span>
  );
}

export function DailyBriefing() {
  const queryClient = useQueryClient();
  const digestQuery = useQuery({
    queryKey: ['digest', 'today'],
    queryFn: () => fetchTodayDigest(),
  });
  const regenerateMutation = useMutation({
    mutationFn: () => fetchTodayDigest(true),
    onSuccess: (data) => queryClient.setQueryData(['digest', 'today'], data),
  });
  const data = digestQuery.data;

  return (
    <div className="rounded-lg border border-slate-200 bg-white p-4">
      <div className="mb-3 flex items-center justify-between">
        <h2 className="flex items-center gap-1.5 text-sm font-semibold text-slate-900">
          <Sparkles className="h-4 w-4 text-violet-500" />
          Today&apos;s Digest
        </h2>
        <button
          type="button"
          onClick={() => regenerateMutation.mutate()}
          disabled={digestQuery.isLoading || regenerateMutation.isPending}
          className="flex items-center gap-1.5 rounded-md border border-slate-200 px-3 py-1.5 text-xs font-medium text-slate-600 hover:bg-slate-50 disabled:opacity-50"
        >
          {regenerateMutation.isPending ? (
            <Loader2 className="h-3.5 w-3.5 animate-spin" />
          ) : (
            <RefreshCw className="h-3.5 w-3.5" />
          )}
          Regenerate
        </button>
      </div>

      {digestQuery.isLoading && (
        <p className="flex items-center gap-1.5 text-xs text-slate-400">
          <Loader2 className="h-3.5 w-3.5 animate-spin" />
          Loading today&apos;s digest...
        </p>
      )}

      {(digestQuery.isError || regenerateMutation.isError) && (
        <p className="text-sm text-red-600">
          {getErrorMessage(
            regenerateMutation.error ?? digestQuery.error,
            "Failed to load today's digest.",
          )}
        </p>
      )}

      {data && (
        <>
          <div className="mb-3 flex flex-wrap gap-2">
            <SignalChip label="Overdue" count={data.signals.overdueCount} />
            <SignalChip label="Stale blockers" count={data.signals.staleBlockersCount} />
            <SignalChip label="Due today" count={data.signals.dueTodayCount} />
            <SignalChip label="Stalled" count={data.signals.staleTasksCount} />
            <SignalChip label="Needs reply" count={data.signals.needsReplyCount} />
            <SignalChip label="At-risk juniors" count={data.signals.atRiskJuniorsCount} />
          </div>
          <div
            className="markdown-prose rounded-md bg-slate-50 p-4"
            // Rendered through renderMarkdownSafely (marked + DOMPurify) —
            // never inject raw AI text here.
            dangerouslySetInnerHTML={{ __html: renderMarkdownSafely(data.briefing) }}
          />
          <p className="mt-2 text-[10px] text-slate-400">
            Generated at {format(parseISO(data.generatedAt), 'MMM d, h:mm a')}
          </p>
        </>
      )}
    </div>
  );
}
