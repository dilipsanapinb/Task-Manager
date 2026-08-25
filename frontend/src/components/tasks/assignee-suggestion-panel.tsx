'use client';

import { useMutation } from '@tanstack/react-query';
import { fetchAssigneeSuggestion } from '@/lib/assignee-suggestion-api';
import { getErrorMessage } from '@/lib/error';
import { SENIORITY_LABELS, SENIORITY_STYLES } from '@/lib/user-ui';
import type { BugSeverity, Priority, TaskType } from '@/lib/types';
import { Loader2, Sparkles, UserCheck } from 'lucide-react';
import clsx from 'clsx';

interface AssigneeSuggestionPanelProps {
  type?: TaskType;
  priority?: Priority;
  severity?: BugSeverity;
  onSelect: (userId: string) => void;
}

export function AssigneeSuggestionPanel({
  type,
  priority,
  severity,
  onSelect,
}: AssigneeSuggestionPanelProps) {
  const mutation = useMutation({
    mutationFn: () => fetchAssigneeSuggestion(type, priority, severity),
  });
  const data = mutation.data;

  return (
    <div className="mt-2 rounded-md border border-slate-200 p-3">
      <div className="mb-2 flex items-center justify-between">
        <h3 className="text-xs font-semibold uppercase tracking-wide text-slate-500">
          Assignee suggestion
        </h3>
        <button
          type="button"
          onClick={() => mutation.mutate()}
          disabled={mutation.isPending}
          className="flex items-center gap-1.5 rounded-md bg-slate-100 px-2.5 py-1 text-xs font-medium text-slate-700 hover:bg-slate-200 disabled:opacity-50"
        >
          {mutation.isPending ? (
            <Loader2 className="h-3.5 w-3.5 animate-spin" />
          ) : (
            <Sparkles className="h-3.5 w-3.5 text-violet-500" />
          )}
          Suggest assignee
        </button>
      </div>

      {mutation.isError && (
        <p className="text-xs text-red-600">
          {getErrorMessage(mutation.error, 'Failed to get a suggestion.')}
        </p>
      )}

      {data && data.candidates.length === 0 && (
        <p className="text-xs text-slate-400">No eligible team members found.</p>
      )}

      {data && data.candidates.length > 0 && (
        <div className="flex flex-col gap-2">
          {data.note && <p className="text-xs text-amber-600">{data.note}</p>}
          <div className="flex flex-col gap-1.5">
            {data.candidates.map((c) => (
              <div
                key={c.user.id}
                className="flex items-center gap-2 rounded-md border border-slate-100 px-2 py-1.5 text-xs"
              >
                <span className="font-medium text-slate-900">{c.user.name}</span>
                {c.user.seniority && (
                  <span
                    className={clsx(
                      'rounded-full px-1.5 py-0.5 text-[10px] font-medium',
                      SENIORITY_STYLES[c.user.seniority],
                    )}
                  >
                    {SENIORITY_LABELS[c.user.seniority]}
                  </span>
                )}
                <span className="flex-1 truncate text-slate-500">{c.reason}</span>
                <button
                  type="button"
                  onClick={() => onSelect(c.user.id)}
                  className="flex shrink-0 items-center gap-1 rounded-md bg-slate-900 px-2 py-1 text-[11px] font-medium text-white hover:bg-slate-800"
                >
                  <UserCheck className="h-3 w-3" />
                  Assign
                </button>
              </div>
            ))}
          </div>
        </div>
      )}
    </div>
  );
}
