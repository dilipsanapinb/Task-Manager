'use client';

import { Modal } from '@/components/ui/modal';
import { STATUS_LABELS } from '@/lib/task-ui';
import type { TaskStatus } from '@/lib/types';
import { Loader2 } from 'lucide-react';

interface StatusChangeDialogProps {
  open: boolean;
  fromStatus: TaskStatus;
  toStatus: TaskStatus;
  reason: string;
  onReasonChange: (value: string) => void;
  pending?: boolean;
  error?: string | null;
  onConfirm: () => void;
  onCancel: () => void;
}

/**
 * A reason is required for every status change, from anyone including an
 * admin — this is the one place that's captured, separate from the general
 * comment thread so it's always tied to that specific transition.
 */
export function StatusChangeDialog({
  open,
  fromStatus,
  toStatus,
  reason,
  onReasonChange,
  pending = false,
  error,
  onConfirm,
  onCancel,
}: StatusChangeDialogProps) {
  const canConfirm = reason.trim().length > 0 && !pending;

  return (
    <Modal open={open} onClose={onCancel} title="Change status" maxWidth="max-w-md">
      <div className="flex flex-col gap-4">
        <p className="text-sm text-slate-600">
          Moving from <span className="font-medium text-slate-900">{STATUS_LABELS[fromStatus]}</span>{' '}
          to <span className="font-medium text-slate-900">{STATUS_LABELS[toStatus]}</span>. Why?
        </p>
        <div>
          <textarea
            value={reason}
            onChange={(e) => onReasonChange(e.target.value)}
            autoFocus
            rows={3}
            placeholder="Reason for this status change..."
            className="w-full rounded-md border border-slate-200 px-3 py-1.5 text-sm"
          />
        </div>
        {error && <p className="text-sm text-red-600">{error}</p>}
        <div className="flex justify-end gap-2">
          <button
            type="button"
            onClick={onCancel}
            className="rounded-md px-3 py-1.5 text-sm font-medium text-slate-600 hover:bg-slate-100"
          >
            Cancel
          </button>
          <button
            type="button"
            onClick={onConfirm}
            disabled={!canConfirm}
            className="flex items-center gap-1.5 rounded-md bg-slate-900 px-4 py-1.5 text-sm font-medium text-white hover:bg-slate-800 disabled:opacity-50"
          >
            {pending && <Loader2 className="h-4 w-4 animate-spin" />}
            Confirm
          </button>
        </div>
      </div>
    </Modal>
  );
}
