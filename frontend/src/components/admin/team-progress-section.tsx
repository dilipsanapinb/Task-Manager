'use client';

import Link from 'next/link';
import { useQuery } from '@tanstack/react-query';
import { fetchTeamProgress } from '@/lib/admin-api';
import { getErrorMessage } from '@/lib/error';
import { ArrowRight, Users } from 'lucide-react';

function CompletionBar({ rate }: { rate: number | null }) {
  if (rate === null) {
    return <p className="text-xs text-slate-400">No tasks yet</p>;
  }
  return (
    <div className="flex items-center gap-2">
      <div className="h-2 flex-1 overflow-hidden rounded-full bg-slate-100">
        <div className="h-full rounded-full bg-emerald-500" style={{ width: `${rate}%` }} />
      </div>
      <span className="w-9 text-right text-xs font-medium text-slate-600">{rate}%</span>
    </div>
  );
}

export function TeamProgressSection() {
  const teamsQuery = useQuery({ queryKey: ['dashboard', 'admin', 'teams'], queryFn: fetchTeamProgress });

  if (teamsQuery.isLoading) {
    return <p className="text-sm text-slate-500">Loading team progress...</p>;
  }
  if (teamsQuery.isError) {
    return (
      <div className="rounded-md border border-red-200 bg-red-50 px-3 py-2 text-sm text-red-700">
        {getErrorMessage(teamsQuery.error, 'Failed to load team progress.')}
      </div>
    );
  }
  if (!teamsQuery.data || teamsQuery.data.length === 0) {
    return <p className="text-sm text-slate-400">No teams yet.</p>;
  }

  return (
    <div className="grid grid-cols-1 gap-4 sm:grid-cols-2 lg:grid-cols-3">
      {teamsQuery.data.map((t) => (
        <div
          key={t.team.id}
          className="flex flex-col rounded-lg border border-slate-200 bg-white p-4 shadow-sm"
        >
          <div className="flex items-start justify-between gap-2">
            <div>
              <h3 className="text-sm font-semibold text-slate-900">{t.team.name}</h3>
              <p className="mt-0.5 flex items-center gap-1 text-xs text-slate-500">
                <Users className="h-3 w-3" />
                {t.memberCount} member{t.memberCount === 1 ? '' : 's'}
                {t.team.lead && ` · led by ${t.team.lead.name}`}
              </p>
            </div>
          </div>

          <div className="mt-3 grid grid-cols-4 gap-2 text-center">
            <div>
              <p className="text-sm font-semibold text-slate-900">{t.active}</p>
              <p className="text-[10px] uppercase tracking-wide text-slate-400">Active</p>
            </div>
            <div>
              <p className="text-sm font-semibold text-slate-900">{t.completed}</p>
              <p className="text-[10px] uppercase tracking-wide text-slate-400">Done</p>
            </div>
            <div>
              <p className={`text-sm font-semibold ${t.blocked > 0 ? 'text-amber-600' : 'text-slate-900'}`}>
                {t.blocked}
              </p>
              <p className="text-[10px] uppercase tracking-wide text-slate-400">Blocked</p>
            </div>
            <div>
              <p className={`text-sm font-semibold ${t.overdue > 0 ? 'text-red-600' : 'text-slate-900'}`}>
                {t.overdue}
              </p>
              <p className="text-[10px] uppercase tracking-wide text-slate-400">Overdue</p>
            </div>
          </div>

          <div className="mt-3">
            <CompletionBar rate={t.completionRate} />
          </div>

          <Link
            href={`/tasks?teamId=${t.team.id}`}
            className="mt-3 flex items-center justify-center gap-1 rounded-md border border-slate-200 py-1.5 text-xs font-medium text-slate-600 hover:bg-slate-50"
          >
            View tasks
            <ArrowRight className="h-3 w-3" />
          </Link>
        </div>
      ))}
    </div>
  );
}
