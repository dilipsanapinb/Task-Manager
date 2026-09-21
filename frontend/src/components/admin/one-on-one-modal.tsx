'use client';

import { useEffect } from 'react';
import { useMutation } from '@tanstack/react-query';
import { fetchOneOnOne } from '@/lib/reviews-api';
import { getErrorMessage } from '@/lib/error';
import { renderMarkdownSafely } from '@/lib/markdown';
import { Modal } from '@/components/ui/modal';
import { Loader2 } from 'lucide-react';
import clsx from 'clsx';

interface OneOnOneModalProps {
  target: { id: string; name: string } | null;
  onClose: () => void;
}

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

export function OneOnOneModal({ target, onClose }: OneOnOneModalProps) {
  const mutation = useMutation({ mutationFn: (userId: string) => fetchOneOnOne(userId) });
  const { mutate, reset } = mutation;

  // Auto-generate when the modal opens for a person; reset when it closes.
  useEffect(() => {
    if (target) {
      mutate(target.id);
    } else {
      reset();
    }
  }, [target, mutate, reset]);

  const data = mutation.data;

  return (
    <Modal
      open={!!target}
      onClose={onClose}
      title={target ? `1:1 prep — ${target.name}` : '1:1 prep'}
      size="full"
    >
      {mutation.isPending && (
        <p className="flex items-center gap-1.5 text-sm text-slate-500">
          <Loader2 className="h-4 w-4 animate-spin" /> Preparing talking points…
        </p>
      )}

      {mutation.isError && (
        <p className="text-sm text-red-600">
          {getErrorMessage(mutation.error, 'Failed to prepare the 1:1 sheet.')}
        </p>
      )}

      {data && (
        <div className="flex flex-col gap-3">
          <div className="flex flex-wrap gap-2">
            <SignalChip label="Completed (7d)" count={data.signals.completedCount} />
            <SignalChip label="Active" count={data.signals.activeCount} />
            <SignalChip label="Blocked" count={data.signals.blockedCount} tone="red" />
            <SignalChip label="Overdue" count={data.signals.overdueCount} tone="red" />
            <SignalChip label="Stalled" count={data.signals.stalledCount} tone="red" />
            <SignalChip label="Updates (7d)" count={data.signals.dailyUpdateCount} />
          </div>
          <div
            className="markdown-prose rounded-md bg-slate-50 p-4"
            dangerouslySetInnerHTML={{ __html: renderMarkdownSafely(data.sheet) }}
          />
          <p className="text-[10px] text-slate-400">
            A drafting aid grounded in the last 7 days of activity — review before your conversation.
          </p>
        </div>
      )}
    </Modal>
  );
}
