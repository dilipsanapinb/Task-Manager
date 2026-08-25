'use client';

import { useState } from 'react';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { apiClient } from '@/lib/api-client';
import { AiExtractedTask, Priority, Task, User } from '@/lib/types';
import { PRIORITY_ORDER } from '@/lib/task-ui';
import { AlertTriangle, CheckCircle2, Loader2, Sparkles, X } from 'lucide-react';

type AiExtractResponse = AiExtractedTask & { aiInteractionId: string };

interface EditableFields {
  title: string;
  assigneeId: string;
  priority: Priority;
  dueDate: string;
}

export function AiQuickAdd() {
  const queryClient = useQueryClient();
  const [text, setText] = useState('');
  const [result, setResult] = useState<AiExtractResponse | null>(null);
  const [fields, setFields] = useState<EditableFields | null>(null);
  const [justCreated, setJustCreated] = useState(false);

  const usersQuery = useQuery({
    queryKey: ['users'],
    queryFn: async () => (await apiClient.get<User[]>('/users')).data,
  });

  const extractMutation = useMutation({
    mutationFn: async (input: string) =>
      (await apiClient.post<AiExtractResponse>('/ai/extract-task', { text: input })).data,
    onSuccess: (data) => {
      setResult(data);
      setFields({
        title: data.title ?? '',
        assigneeId: data.assigneeId ?? '',
        priority: data.priority ?? 'MEDIUM',
        dueDate: data.dueDate ? data.dueDate.slice(0, 10) : '',
      });
      setJustCreated(false);
    },
  });

  const confirmMutation = useMutation({
    mutationFn: async () => {
      if (!fields) throw new Error('Nothing to confirm');
      return (
        await apiClient.post<Task>('/ai/tasks/confirm', {
          aiInteractionId: result?.aiInteractionId,
          title: fields.title,
          assigneeId: fields.assigneeId || undefined,
          priority: fields.priority,
          dueDate: fields.dueDate ? new Date(fields.dueDate).toISOString() : undefined,
          projectId: result?.projectId ?? undefined,
        })
      ).data;
    },
    onSuccess: () => {
      queryClient.invalidateQueries({ queryKey: ['tasks'] });
      queryClient.invalidateQueries({ queryKey: ['dashboard'] });
      setJustCreated(true);
      setTimeout(() => {
        setResult(null);
        setFields(null);
        setText('');
        setJustCreated(false);
      }, 1200);
    },
  });

  const handleSubmit = (e: React.FormEvent) => {
    e.preventDefault();
    if (!text.trim() || extractMutation.isPending) return;
    extractMutation.mutate(text.trim());
  };

  const handleDiscard = () => {
    setResult(null);
    setFields(null);
    extractMutation.reset();
  };

  return (
    <div className="rounded-lg border border-slate-200 bg-white p-4 shadow-sm">
      <form onSubmit={handleSubmit} className="flex items-center gap-2">
        <Sparkles className="h-5 w-5 shrink-0 text-violet-500" />
        <input
          type="text"
          value={text}
          onChange={(e) => setText(e.target.value)}
          placeholder="Tell me what you're doing, e.g. &quot;Mayur, investigate why deployment is failing by Friday&quot;"
          className="flex-1 rounded-md border border-slate-200 px-3 py-2 text-sm focus:border-slate-400 focus:outline-none"
          disabled={extractMutation.isPending}
        />
        <button
          type="submit"
          disabled={!text.trim() || extractMutation.isPending}
          className="flex items-center gap-1.5 rounded-md bg-slate-900 px-4 py-2 text-sm font-medium text-white hover:bg-slate-800 disabled:opacity-50"
        >
          {extractMutation.isPending && <Loader2 className="h-4 w-4 animate-spin" />}
          Add
        </button>
      </form>

      {extractMutation.isError && (
        <p className="mt-2 text-sm text-red-600">
          Couldn&apos;t process that. Try rephrasing, or add the task manually from the Tasks page.
        </p>
      )}

      {result && fields && (
        <div className="mt-4 rounded-lg border border-violet-200 bg-violet-50/50 p-4">
          <div className="mb-3 flex items-center justify-between">
            <span className="text-xs font-medium uppercase tracking-wide text-violet-700">
              AI suggestion &middot; {Math.round(result.confidence * 100)}% confidence
            </span>
            <button
              type="button"
              onClick={handleDiscard}
              className="text-slate-400 hover:text-slate-600"
              aria-label="Discard suggestion"
            >
              <X className="h-4 w-4" />
            </button>
          </div>

          {result.clarificationNeeded && (
            <div className="mb-3 flex items-start gap-2 rounded-md bg-amber-50 px-3 py-2 text-sm text-amber-800">
              <AlertTriangle className="mt-0.5 h-4 w-4 shrink-0" />
              <span>AI needs clarification: {result.clarificationNeeded}</span>
            </div>
          )}

          {result.duplicateCandidates.length > 0 && (
            <div className="mb-3 rounded-md bg-amber-50 px-3 py-2 text-sm text-amber-800">
              This looks similar to {result.duplicateCandidates.length} existing task
              {result.duplicateCandidates.length > 1 ? 's' : ''}:
              <ul className="mt-1 list-inside list-disc">
                {result.duplicateCandidates.map((t) => (
                  <li key={t.id}>{t.title}</li>
                ))}
              </ul>
            </div>
          )}

          <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
            <div className="sm:col-span-2">
              <label className="mb-1 block text-xs font-medium text-slate-600">Title</label>
              <input
                value={fields.title}
                onChange={(e) => setFields({ ...fields, title: e.target.value })}
                className="w-full rounded-md border border-slate-200 px-3 py-1.5 text-sm"
              />
            </div>
            <div>
              <label className="mb-1 flex flex-wrap items-center gap-1.5 text-xs font-medium text-slate-600">
                Assignee
                {result.assignee && !result.assigneeId && (
                  <span className="rounded-full bg-slate-200 px-1.5 py-0.5 text-[10px] font-normal text-slate-600">
                    &quot;{result.assignee}&quot; not matched
                  </span>
                )}
              </label>
              <select
                value={fields.assigneeId}
                onChange={(e) => setFields({ ...fields, assigneeId: e.target.value })}
                className="w-full rounded-md border border-slate-200 px-3 py-1.5 text-sm"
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
                value={fields.priority}
                onChange={(e) => setFields({ ...fields, priority: e.target.value as Priority })}
                className="w-full rounded-md border border-slate-200 px-3 py-1.5 text-sm"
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
                value={fields.dueDate}
                onChange={(e) => setFields({ ...fields, dueDate: e.target.value })}
                className="w-full rounded-md border border-slate-200 px-3 py-1.5 text-sm"
              />
            </div>
          </div>

          <div className="mt-4 flex items-center justify-end gap-2">
            {justCreated ? (
              <span className="flex items-center gap-1.5 text-sm font-medium text-green-700">
                <CheckCircle2 className="h-4 w-4" /> Task created
              </span>
            ) : (
              <>
                <button
                  type="button"
                  onClick={handleDiscard}
                  className="rounded-md px-3 py-1.5 text-sm font-medium text-slate-600 hover:bg-slate-100"
                >
                  Discard
                </button>
                <button
                  type="button"
                  onClick={() => confirmMutation.mutate()}
                  disabled={!fields.title.trim() || confirmMutation.isPending}
                  className="flex items-center gap-1.5 rounded-md bg-slate-900 px-4 py-1.5 text-sm font-medium text-white hover:bg-slate-800 disabled:opacity-50"
                >
                  {confirmMutation.isPending && <Loader2 className="h-4 w-4 animate-spin" />}
                  Confirm &amp; create task
                </button>
              </>
            )}
          </div>
          {confirmMutation.isError && (
            <p className="mt-2 text-sm text-red-600">Failed to create task. Try again.</p>
          )}
        </div>
      )}
    </div>
  );
}
