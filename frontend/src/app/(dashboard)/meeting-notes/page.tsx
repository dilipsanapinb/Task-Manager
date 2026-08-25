'use client';

import { useState } from 'react';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { apiClient } from '@/lib/api-client';
import { fetchUsers } from '@/lib/users-api';
import { getErrorMessage } from '@/lib/error';
import { BulkExtractResult, BulkExtractedTask, Priority, Task } from '@/lib/types';
import { PRIORITY_ORDER } from '@/lib/task-ui';
import { MarkdownInput } from '@/components/shared/markdown-input';
import {
  AlertTriangle,
  CheckCircle2,
  Loader2,
  NotebookPen,
  Trash2,
  XCircle,
} from 'lucide-react';

interface ReviewItem {
  key: string;
  included: boolean;
  source: BulkExtractedTask;
  title: string;
  assigneeId: string;
  priority: Priority;
  dueDate: string;
  status: 'idle' | 'creating' | 'created' | 'error';
  error?: string;
}

function toReviewItems(tasks: BulkExtractedTask[]): ReviewItem[] {
  return tasks.map((t, i) => ({
    key: `${i}-${t.title}`,
    included: true,
    source: t,
    title: t.title,
    assigneeId: t.assigneeId ?? '',
    priority: t.priority ?? 'MEDIUM',
    dueDate: t.dueDate ? t.dueDate.slice(0, 10) : '',
    status: 'idle',
  }));
}

export default function MeetingNotesPage() {
  const queryClient = useQueryClient();
  const [notes, setNotes] = useState('');
  const [items, setItems] = useState<ReviewItem[]>([]);

  const usersQuery = useQuery({ queryKey: ['users'], queryFn: fetchUsers });

  const extractMutation = useMutation({
    mutationFn: async (text: string) =>
      (await apiClient.post<BulkExtractResult>('/ai/extract-tasks-bulk', { text })).data,
    onSuccess: (data) => {
      setItems(toReviewItems(data.tasks));
    },
  });

  const handleExtract = () => {
    if (!notes.trim() || extractMutation.isPending) return;
    extractMutation.mutate(notes.trim());
  };

  const updateItem = (key: string, patch: Partial<ReviewItem>) => {
    setItems((prev) => prev.map((it) => (it.key === key ? { ...it, ...patch } : it)));
  };

  const removeItem = (key: string) => {
    setItems((prev) => prev.filter((it) => it.key !== key));
  };

  const includedCount = items.filter((it) => it.included).length;
  const allDone = items.length > 0 && items.every((it) => !it.included || it.status === 'created');

  const createAllMutation = useMutation({
    mutationFn: async () => {
      const toCreate = items.filter((it) => it.included && it.status !== 'created');
      for (const item of toCreate) {
        updateItem(item.key, { status: 'creating' });
        try {
          await apiClient.post<Task>('/ai/tasks/confirm', {
            title: item.title,
            assigneeId: item.assigneeId || undefined,
            priority: item.priority,
            dueDate: item.dueDate ? new Date(item.dueDate).toISOString() : undefined,
          });
          updateItem(item.key, { status: 'created' });
        } catch (err) {
          updateItem(item.key, {
            status: 'error',
            error: getErrorMessage(err, 'Failed to create task'),
          });
        }
      }
    },
    onSuccess: () => {
      queryClient.invalidateQueries({ queryKey: ['tasks'] });
      queryClient.invalidateQueries({ queryKey: ['dashboard'] });
    },
  });

  const handleStartOver = () => {
    setNotes('');
    setItems([]);
    extractMutation.reset();
  };

  return (
    <div className="mx-auto max-w-4xl space-y-6">
      <div>
        <h1 className="flex items-center gap-2 text-xl font-semibold text-slate-900">
          <NotebookPen className="h-5 w-5 text-violet-500" />
          Meeting Notes &rarr; Tasks
        </h1>
        <p className="mt-1 text-sm text-slate-500">
          Paste your daily standup or meeting notes below. AI will scan the whole document and
          propose one task per action item &mdash; review and edit each before anything is
          created.
        </p>
      </div>

      <MarkdownInput
        value={notes}
        onChange={setNotes}
        placeholder={
          'e.g.\n\n## Standup — Aug 19\n\n- Mayur will investigate the deployment failure by Friday\n- Owner to review the pgAdmin setup docs next week\n- Blocked: waiting on DNS access for the staging cutover'
        }
        disabled={extractMutation.isPending}
      />

      <div className="flex items-center gap-3">
        <button
          type="button"
          onClick={handleExtract}
          disabled={!notes.trim() || extractMutation.isPending}
          className="flex items-center gap-1.5 rounded-md bg-slate-900 px-4 py-2 text-sm font-medium text-white hover:bg-slate-800 disabled:opacity-50"
        >
          {extractMutation.isPending && <Loader2 className="h-4 w-4 animate-spin" />}
          Extract tasks
        </button>
        {items.length > 0 && (
          <button
            type="button"
            onClick={handleStartOver}
            className="rounded-md px-3 py-2 text-sm font-medium text-slate-600 hover:bg-slate-100"
          >
            Start over
          </button>
        )}
      </div>

      {extractMutation.isError && (
        <p className="text-sm text-red-600">
          {getErrorMessage(extractMutation.error, "Couldn't extract tasks from that text.")}
        </p>
      )}

      {extractMutation.isSuccess && items.length === 0 && (
        <p className="rounded-md bg-slate-50 px-3 py-2 text-sm text-slate-500">
          No action items found in that text.
        </p>
      )}

      {items.length > 0 && (
        <div className="space-y-3">
          <div className="flex items-center justify-between">
            <h2 className="text-sm font-medium text-slate-700">
              {items.length} task{items.length > 1 ? 's' : ''} found &middot; {includedCount}{' '}
              selected
            </h2>
            {!allDone && (
              <button
                type="button"
                onClick={() => createAllMutation.mutate()}
                disabled={includedCount === 0 || createAllMutation.isPending}
                className="flex items-center gap-1.5 rounded-md bg-slate-900 px-4 py-1.5 text-sm font-medium text-white hover:bg-slate-800 disabled:opacity-50"
              >
                {createAllMutation.isPending && <Loader2 className="h-4 w-4 animate-spin" />}
                Create {includedCount} task{includedCount === 1 ? '' : 's'}
              </button>
            )}
            {allDone && (
              <span className="flex items-center gap-1.5 text-sm font-medium text-green-700">
                <CheckCircle2 className="h-4 w-4" /> All done
              </span>
            )}
          </div>

          {items.map((item) => (
            <div
              key={item.key}
              className={`rounded-lg border p-4 ${
                item.status === 'created'
                  ? 'border-green-200 bg-green-50/50'
                  : item.status === 'error'
                    ? 'border-red-200 bg-red-50/50'
                    : 'border-slate-200 bg-white'
              }`}
            >
              <div className="mb-3 flex items-start justify-between gap-3">
                <label className="flex items-center gap-2">
                  <input
                    type="checkbox"
                    checked={item.included}
                    onChange={(e) => updateItem(item.key, { included: e.target.checked })}
                    disabled={item.status === 'creating' || item.status === 'created'}
                    className="h-4 w-4 rounded border-slate-300"
                  />
                  <span className="text-xs font-medium uppercase tracking-wide text-violet-700">
                    {Math.round(item.source.confidence * 100)}% confidence
                  </span>
                </label>
                <div className="flex items-center gap-2">
                  {item.status === 'created' && (
                    <span className="flex items-center gap-1 text-xs font-medium text-green-700">
                      <CheckCircle2 className="h-3.5 w-3.5" /> Created
                    </span>
                  )}
                  {item.status === 'creating' && (
                    <Loader2 className="h-3.5 w-3.5 animate-spin text-slate-400" />
                  )}
                  {item.status === 'idle' && (
                    <button
                      type="button"
                      onClick={() => removeItem(item.key)}
                      className="text-slate-400 hover:text-slate-600"
                      aria-label="Remove"
                    >
                      <Trash2 className="h-4 w-4" />
                    </button>
                  )}
                </div>
              </div>

              {item.source.clarificationNeeded && (
                <div className="mb-3 flex items-start gap-2 rounded-md bg-amber-50 px-3 py-2 text-xs text-amber-800">
                  <AlertTriangle className="mt-0.5 h-3.5 w-3.5 shrink-0" />
                  <span>{item.source.clarificationNeeded}</span>
                </div>
              )}

              {item.source.duplicateCandidates.length > 0 && (
                <div className="mb-3 rounded-md bg-amber-50 px-3 py-2 text-xs text-amber-800">
                  Similar to existing: {item.source.duplicateCandidates.map((t) => t.title).join(', ')}
                </div>
              )}

              {item.status === 'error' && (
                <div className="mb-3 flex items-start gap-2 rounded-md bg-red-50 px-3 py-2 text-xs text-red-700">
                  <XCircle className="mt-0.5 h-3.5 w-3.5 shrink-0" />
                  <span>{item.error}</span>
                </div>
              )}

              <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
                <div className="sm:col-span-2">
                  <label className="mb-1 block text-xs font-medium text-slate-600">Title</label>
                  <input
                    value={item.title}
                    onChange={(e) => updateItem(item.key, { title: e.target.value })}
                    disabled={item.status !== 'idle'}
                    className="w-full rounded-md border border-slate-200 px-3 py-1.5 text-sm disabled:bg-slate-50"
                  />
                </div>
                <div>
                  <label className="mb-1 block text-xs font-medium text-slate-600">
                    Assignee
                    {item.source.assignee && !item.source.assigneeId && (
                      <span className="ml-1.5 rounded-full bg-slate-200 px-1.5 py-0.5 text-[10px] font-normal text-slate-600">
                        &quot;{item.source.assignee}&quot; not matched
                      </span>
                    )}
                  </label>
                  <select
                    value={item.assigneeId}
                    onChange={(e) => updateItem(item.key, { assigneeId: e.target.value })}
                    disabled={item.status !== 'idle'}
                    className="w-full rounded-md border border-slate-200 px-3 py-1.5 text-sm disabled:bg-slate-50"
                  >
                    <option value="">Unassigned</option>
                    {usersQuery.data?.map((u) => (
                      <option key={u.id} value={u.id}>
                        {u.name}
                      </option>
                    ))}
                  </select>
                </div>
                <div>
                  <label className="mb-1 block text-xs font-medium text-slate-600">Priority</label>
                  <select
                    value={item.priority}
                    onChange={(e) =>
                      updateItem(item.key, { priority: e.target.value as Priority })
                    }
                    disabled={item.status !== 'idle'}
                    className="w-full rounded-md border border-slate-200 px-3 py-1.5 text-sm disabled:bg-slate-50"
                  >
                    {PRIORITY_ORDER.map((p) => (
                      <option key={p} value={p}>
                        {p}
                      </option>
                    ))}
                  </select>
                </div>
                <div>
                  <label className="mb-1 block text-xs font-medium text-slate-600">Due date</label>
                  <input
                    type="date"
                    value={item.dueDate}
                    onChange={(e) => updateItem(item.key, { dueDate: e.target.value })}
                    disabled={item.status !== 'idle'}
                    className="w-full rounded-md border border-slate-200 px-3 py-1.5 text-sm disabled:bg-slate-50"
                  />
                </div>
              </div>
            </div>
          ))}
        </div>
      )}
    </div>
  );
}
