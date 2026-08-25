'use client';

import { useMutation } from '@tanstack/react-query';
import Link from 'next/link';
import { fetchSimilarBugs } from '@/lib/similar-bugs-api';
import { getErrorMessage } from '@/lib/error';
import { SEVERITY_LABELS, SEVERITY_STYLES } from '@/lib/task-ui';
import { Loader2, SearchCode } from 'lucide-react';
import clsx from 'clsx';

interface SimilarBugsPanelProps {
  title: string;
  description?: string;
}

export function SimilarBugsPanel({ title, description }: SimilarBugsPanelProps) {
  const mutation = useMutation({
    mutationFn: () => fetchSimilarBugs(title, description),
  });
  const data = mutation.data;

  return (
    <div className="rounded-md border border-slate-200 p-3">
      <div className="mb-2 flex items-center justify-between">
        <h3 className="text-xs font-semibold uppercase tracking-wide text-slate-500">
          Similar bugs
        </h3>
        <button
          type="button"
          onClick={() => mutation.mutate()}
          disabled={mutation.isPending || !title.trim()}
          className="flex items-center gap-1.5 rounded-md bg-slate-100 px-2.5 py-1 text-xs font-medium text-slate-700 hover:bg-slate-200 disabled:opacity-50"
        >
          {mutation.isPending ? (
            <Loader2 className="h-3.5 w-3.5 animate-spin" />
          ) : (
            <SearchCode className="h-3.5 w-3.5 text-violet-500" />
          )}
          Check for similar bugs
        </button>
      </div>

      {mutation.isError && (
        <p className="text-xs text-red-600">
          {getErrorMessage(mutation.error, 'Failed to check for similar bugs.')}
        </p>
      )}

      {data && data.candidates.length === 0 && (
        <p className="text-xs text-slate-400">No similar past bugs found.</p>
      )}

      {data && data.candidates.length > 0 && (
        <div className="flex flex-col gap-2">
          {data.note && <p className="text-xs text-slate-600">{data.note}</p>}
          <div className="flex flex-col gap-1.5">
            {data.candidates.map((c) => (
              <Link
                key={c.id}
                href={`/tasks?taskId=${c.id}`}
                className="flex items-center gap-2 rounded-md border border-slate-100 px-2 py-1.5 text-xs hover:bg-slate-50"
              >
                {c.severity && (
                  <span
                    className={clsx(
                      'rounded-full px-1.5 py-0.5 text-[10px] font-medium',
                      SEVERITY_STYLES[c.severity],
                    )}
                  >
                    {SEVERITY_LABELS[c.severity]}
                  </span>
                )}
                <span className="flex-1 truncate text-slate-700">{c.title}</span>
                <span className="text-slate-400">{c.status}</span>
              </Link>
            ))}
          </div>
        </div>
      )}
    </div>
  );
}
