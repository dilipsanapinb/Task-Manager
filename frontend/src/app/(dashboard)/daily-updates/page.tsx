'use client';

import { useEffect, useState } from 'react';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { useAuthStore } from '@/store/auth-store';
import { Role } from '@/lib/types';
import {
  fetchMyDailyUpdate,
  fetchStandup,
  fetchTeamDailyUpdates,
  upsertDailyUpdate,
} from '@/lib/daily-updates-api';
import { getErrorMessage } from '@/lib/error';
import { renderMarkdownSafely } from '@/lib/markdown';
import { MarkdownInput } from '@/components/shared/markdown-input';
import { CheckCircle2, ChevronDown, Loader2, Sparkles } from 'lucide-react';

function todayLocalDateString(): string {
  const d = new Date();
  const y = d.getFullYear();
  const m = String(d.getMonth() + 1).padStart(2, '0');
  const day = String(d.getDate()).padStart(2, '0');
  return `${y}-${m}-${day}`;
}

export default function DailyUpdatesPage() {
  const queryClient = useQueryClient();
  const user = useAuthStore((s) => s.user);
  const isManager = user?.role === Role.ADMIN || user?.role === Role.TEAM_LEAD;

  const [date, setDate] = useState(todayLocalDateString);
  const [text, setText] = useState('');
  const [showRawUpdates, setShowRawUpdates] = useState(false);
  const [standup, setStandup] = useState<{ date: string; standup: string } | null>(null);
  const [justSaved, setJustSaved] = useState(false);

  const myUpdateQuery = useQuery({
    queryKey: ['daily-updates', 'me', date],
    queryFn: () => fetchMyDailyUpdate(date),
  });

  useEffect(() => {
    setText(myUpdateQuery.data?.rawText ?? '');
  }, [myUpdateQuery.data]);

  const saveMutation = useMutation({
    mutationFn: () => upsertDailyUpdate(text.trim(), date),
    onSuccess: () => {
      queryClient.invalidateQueries({ queryKey: ['daily-updates', 'me', date] });
      setJustSaved(true);
      setTimeout(() => setJustSaved(false), 1500);
    },
  });

  const teamUpdatesQuery = useQuery({
    queryKey: ['daily-updates', 'team', date],
    queryFn: () => fetchTeamDailyUpdates(date),
    enabled: isManager && showRawUpdates,
  });

  const standupMutation = useMutation({
    mutationFn: () => fetchStandup(date),
    onSuccess: (data) => setStandup(data),
  });

  return (
    <div className="mx-auto max-w-3xl space-y-8">
      <div>
        <h1 className="text-xl font-semibold text-slate-900">Daily Updates</h1>
        <p className="mt-1 text-sm text-slate-500">
          A couple of lines at day&apos;s end: what shipped, what&apos;s in progress, what&apos;s
          blocked, what&apos;s planned next.
        </p>
      </div>

      <div className="rounded-lg border border-slate-200 bg-white p-4">
        <div className="mb-3 flex items-center justify-between">
          <label className="text-sm font-medium text-slate-700">Your update for</label>
          <input
            type="date"
            value={date}
            onChange={(e) => {
              setDate(e.target.value);
              setStandup(null);
              setJustSaved(false);
            }}
            className="rounded-md border border-slate-200 px-3 py-1.5 text-sm"
          />
        </div>

        {myUpdateQuery.isLoading ? (
          <div className="flex items-center gap-2 text-sm text-slate-500">
            <Loader2 className="h-4 w-4 animate-spin" /> Loading...
          </div>
        ) : (
          <MarkdownInput
            value={text}
            onChange={(v) => {
              setText(v);
              setJustSaved(false);
            }}
            placeholder={'Done: ...\nIn progress: ...\nBlocked: ...\nPlanned: ...'}
            disabled={saveMutation.isPending}
          />
        )}

        <div className="mt-3 flex items-center justify-end gap-2">
          {justSaved && (
            <span className="flex items-center gap-1 text-xs font-medium text-green-700">
              <CheckCircle2 className="h-3.5 w-3.5" /> Saved
            </span>
          )}
          <button
            type="button"
            onClick={() => saveMutation.mutate()}
            disabled={!text.trim() || saveMutation.isPending}
            className="flex items-center gap-1.5 rounded-md bg-slate-900 px-4 py-1.5 text-sm font-medium text-white hover:bg-slate-800 disabled:opacity-50"
          >
            {saveMutation.isPending && <Loader2 className="h-4 w-4 animate-spin" />}
            {myUpdateQuery.data ? 'Update' : 'Save'}
          </button>
        </div>
        {saveMutation.isError && (
          <p className="mt-2 text-sm text-red-600">
            {getErrorMessage(saveMutation.error, 'Failed to save your update.')}
          </p>
        )}
      </div>

      {isManager && (
        <div className="rounded-lg border border-slate-200 bg-white p-4">
          <div className="mb-3 flex items-center justify-between">
            <h2 className="flex items-center gap-1.5 text-sm font-semibold text-slate-900">
              <Sparkles className="h-4 w-4 text-violet-500" />
              Team standup
            </h2>
            <button
              type="button"
              onClick={() => standupMutation.mutate()}
              disabled={standupMutation.isPending}
              className="flex items-center gap-1.5 rounded-md bg-slate-900 px-3 py-1.5 text-xs font-medium text-white hover:bg-slate-800 disabled:opacity-50"
            >
              {standupMutation.isPending && <Loader2 className="h-3.5 w-3.5 animate-spin" />}
              Generate standup for {date}
            </button>
          </div>

          {standupMutation.isError && (
            <p className="text-sm text-red-600">
              {getErrorMessage(standupMutation.error, 'Failed to generate the standup.')}
            </p>
          )}

          {standup && standup.date === date && (
            <div
              className="markdown-prose rounded-md bg-slate-50 p-4"
              // Rendered through renderMarkdownSafely (marked + DOMPurify) —
              // never inject raw AI/user text here.
              dangerouslySetInnerHTML={{ __html: renderMarkdownSafely(standup.standup) }}
            />
          )}

          <button
            type="button"
            onClick={() => setShowRawUpdates((v) => !v)}
            className="mt-3 flex items-center gap-1 text-xs font-medium text-slate-500 hover:text-slate-700"
          >
            <ChevronDown
              className={`h-3.5 w-3.5 transition-transform ${showRawUpdates ? 'rotate-180' : ''}`}
            />
            {showRawUpdates ? 'Hide' : 'Show'} raw updates for {date}
          </button>

          {showRawUpdates && (
            <div className="mt-3 space-y-2">
              {teamUpdatesQuery.isLoading && (
                <p className="text-xs text-slate-400">Loading...</p>
              )}
              {teamUpdatesQuery.data?.map((entry) => (
                <div key={entry.user.id} className="rounded-md border border-slate-100 p-2.5">
                  <p className="text-xs font-medium text-slate-700">{entry.user.name}</p>
                  <p className="mt-0.5 text-xs text-slate-500">
                    {entry.text ?? <span className="italic">No update submitted.</span>}
                  </p>
                </div>
              ))}
            </div>
          )}
        </div>
      )}
    </div>
  );
}
