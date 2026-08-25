'use client';

import { useState } from 'react';
import { useMutation } from '@tanstack/react-query';
import { useAuthStore } from '@/store/auth-store';
import { Role, type NlQueryResult } from '@/lib/types';
import { askQuestion } from '@/lib/nl-query-api';
import { getErrorMessage } from '@/lib/error';
import { renderMarkdownSafely } from '@/lib/markdown';
import { ChevronDown, Loader2, Search, Sparkles } from 'lucide-react';

const EXAMPLE_QUESTIONS = [
  "Who's overloaded right now?",
  'Show me everything blocked',
  'What did the team finish this week?',
  'Is the SBOne project on track?',
];

const TOOL_LABELS: Record<string, string> = {
  get_workload_summary: 'Workload summary',
  get_blocked_tasks: 'Blocked tasks',
  get_overdue_tasks: 'Overdue tasks',
  get_velocity: 'Velocity',
  get_cycle_time_stats: 'Cycle time stats',
  get_completed_tasks: 'Completed tasks',
  list_projects: 'Project list',
  get_project_health: 'Project health',
};

interface QaEntry {
  question: string;
  result?: NlQueryResult;
  error?: string;
  showDetail: boolean;
}

export default function AskPage() {
  const user = useAuthStore((s) => s.user);
  const [input, setInput] = useState('');
  const [history, setHistory] = useState<QaEntry[]>([]);

  const askMutation = useMutation({
    mutationFn: askQuestion,
  });

  const isManager = user?.role === Role.ADMIN || user?.role === Role.TEAM_LEAD;
  if (!isManager) {
    return (
      <div className="flex h-full items-center justify-center text-sm text-slate-500">
        You don&apos;t have access to this page.
      </div>
    );
  }

  const submit = (question: string) => {
    const trimmed = question.trim();
    if (!trimmed || askMutation.isPending) return;
    setInput('');
    const index = history.length;
    setHistory((h) => [...h, { question: trimmed, showDetail: false }]);
    askMutation.mutate(trimmed, {
      onSuccess: (result) => {
        setHistory((h) => h.map((e, i) => (i === index ? { ...e, result } : e)));
      },
      onError: (error) => {
        setHistory((h) =>
          h.map((e, i) =>
            i === index ? { ...e, error: getErrorMessage(error, "Couldn't answer that.") } : e,
          ),
        );
      },
    });
  };

  const toggleDetail = (index: number) => {
    setHistory((h) => h.map((e, i) => (i === index ? { ...e, showDetail: !e.showDetail } : e)));
  };

  return (
    <div className="mx-auto flex h-full max-w-3xl flex-col">
      <div className="mb-4">
        <h1 className="flex items-center gap-2 text-xl font-semibold text-slate-900">
          <Sparkles className="h-5 w-5 text-violet-500" />
          Ask your data
        </h1>
        <p className="mt-1 text-sm text-slate-500">
          Ask a question about the team&apos;s tasks and projects — AI fetches real data to answer,
          it never guesses.
        </p>
      </div>

      {history.length === 0 && (
        <div className="mb-4 flex flex-wrap gap-2">
          {EXAMPLE_QUESTIONS.map((q) => (
            <button
              key={q}
              type="button"
              onClick={() => submit(q)}
              className="rounded-full border border-slate-200 bg-white px-3 py-1.5 text-xs text-slate-600 hover:bg-slate-50"
            >
              {q}
            </button>
          ))}
        </div>
      )}

      <div className="flex-1 space-y-4 overflow-y-auto pb-4">
        {history.map((entry, i) => (
          <div key={i} className="space-y-2">
            <div className="ml-auto max-w-[80%] rounded-lg bg-slate-900 px-3 py-2 text-sm text-white">
              {entry.question}
            </div>

            <div className="max-w-[85%] rounded-lg border border-slate-200 bg-white px-4 py-3">
              {!entry.result && !entry.error && (
                <div className="flex items-center gap-2 text-sm text-slate-500">
                  <Loader2 className="h-4 w-4 animate-spin" /> Checking...
                </div>
              )}
              {entry.error && <p className="text-sm text-red-600">{entry.error}</p>}
              {entry.result && (
                <>
                  <div
                    className="markdown-prose"
                    // Rendered through renderMarkdownSafely (marked + DOMPurify) —
                    // never inject raw AI text here.
                    dangerouslySetInnerHTML={{ __html: renderMarkdownSafely(entry.result.answer) }}
                  />
                  {entry.result.toolCalls.length > 0 && (
                    <div className="mt-2 border-t border-slate-100 pt-2">
                      <button
                        type="button"
                        onClick={() => toggleDetail(i)}
                        className="flex items-center gap-1 text-[11px] font-medium text-slate-400 hover:text-slate-600"
                      >
                        <ChevronDown
                          className={`h-3 w-3 transition-transform ${entry.showDetail ? 'rotate-180' : ''}`}
                        />
                        What I checked ({entry.result.toolCalls.length})
                      </button>
                      {entry.showDetail && (
                        <ul className="mt-1 space-y-0.5 text-[11px] text-slate-500">
                          {entry.result.toolCalls.map((tc, j) => (
                            <li key={j}>
                              {TOOL_LABELS[tc.name] ?? tc.name}
                              {Object.keys(tc.args).length > 0 && (
                                <span className="text-slate-400">
                                  {' '}
                                  ({Object.entries(tc.args).map(([k, v]) => `${k}: ${v}`).join(', ')})
                                </span>
                              )}
                            </li>
                          ))}
                        </ul>
                      )}
                    </div>
                  )}
                </>
              )}
            </div>
          </div>
        ))}
      </div>

      <form
        onSubmit={(e) => {
          e.preventDefault();
          submit(input);
        }}
        className="flex items-center gap-2 border-t border-slate-200 pt-4"
      >
        <Search className="h-4 w-4 shrink-0 text-slate-400" />
        <input
          type="text"
          value={input}
          onChange={(e) => setInput(e.target.value)}
          placeholder="e.g. Who's overloaded this week?"
          disabled={askMutation.isPending}
          className="flex-1 rounded-md border border-slate-200 px-3 py-2 text-sm focus:border-slate-400 focus:outline-none"
        />
        <button
          type="submit"
          disabled={!input.trim() || askMutation.isPending}
          className="flex items-center gap-1.5 rounded-md bg-slate-900 px-4 py-2 text-sm font-medium text-white hover:bg-slate-800 disabled:opacity-50"
        >
          {askMutation.isPending && <Loader2 className="h-4 w-4 animate-spin" />}
          Ask
        </button>
      </form>
    </div>
  );
}
