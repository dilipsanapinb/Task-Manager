'use client';

import { useState } from 'react';
import { useQuery } from '@tanstack/react-query';
import { Plus, Users } from 'lucide-react';
import { useAuthStore } from '@/store/auth-store';
import { Role } from '@/lib/types';
import { fetchTeams } from '@/lib/teams-api';
import { getErrorMessage } from '@/lib/error';
import { Avatar } from '@/components/teams/avatar';
import { TeamFormModal } from '@/components/teams/team-form-modal';
import { TeamDetailModal } from '@/components/teams/team-detail-modal';

export default function TeamsPage() {
  const user = useAuthStore((s) => s.user);
  const [showCreateModal, setShowCreateModal] = useState(false);
  const [selectedTeamId, setSelectedTeamId] = useState<string | null>(null);

  const teamsQuery = useQuery({ queryKey: ['teams'], queryFn: fetchTeams });

  if (user?.role === Role.MEMBER) {
    return (
      <div className="flex h-full items-center justify-center text-sm text-slate-500">
        You don&apos;t have access to this page.
      </div>
    );
  }

  const isAdmin = user?.role === Role.ADMIN;

  return (
    <div>
      <div className="mb-6 flex items-center justify-between">
        <div>
          <h1 className="text-xl font-semibold tracking-tight text-slate-900">Teams</h1>
          <p className="mt-1 text-sm text-slate-500">Manage teams, leads, and membership.</p>
        </div>
        {isAdmin && (
          <button
            type="button"
            onClick={() => setShowCreateModal(true)}
            className="flex items-center gap-1.5 rounded-md bg-slate-900 px-3 py-2 text-sm font-medium text-white transition-colors hover:bg-slate-800"
          >
            <Plus className="h-4 w-4" />
            New Team
          </button>
        )}
      </div>

      {teamsQuery.isLoading && <p className="text-sm text-slate-500">Loading teams...</p>}
      {teamsQuery.isError && (
        <div className="rounded-md border border-red-200 bg-red-50 px-3 py-2 text-sm text-red-700">
          {getErrorMessage(teamsQuery.error, 'Failed to load teams.')}
        </div>
      )}

      {teamsQuery.data && teamsQuery.data.length === 0 && (
        <div className="flex flex-col items-center justify-center rounded-lg border border-dashed border-slate-300 bg-white py-16 text-center">
          <Users className="mb-3 h-8 w-8 text-slate-300" />
          <p className="text-sm font-medium text-slate-900">No teams yet</p>
          <p className="mt-1 text-sm text-slate-500">
            {isAdmin ? 'Create your first team to get started.' : 'No teams have been created yet.'}
          </p>
        </div>
      )}

      {teamsQuery.data && teamsQuery.data.length > 0 && (
        <div className="grid grid-cols-1 gap-4 sm:grid-cols-2 lg:grid-cols-3">
          {teamsQuery.data.map((team) => (
            <button
              key={team.id}
              type="button"
              onClick={() => setSelectedTeamId(team.id)}
              className="flex flex-col rounded-lg border border-slate-200 bg-white p-4 text-left shadow-sm transition-colors hover:border-slate-300"
            >
              <h2 className="text-sm font-semibold text-slate-900">{team.name}</h2>
              <p className="mt-1 line-clamp-2 text-sm text-slate-500">
                {team.description || 'No description'}
              </p>
              <div className="mt-3 text-xs text-slate-500">
                Lead:{' '}
                <span className="font-medium text-slate-700">
                  {team.lead?.name ?? 'Unassigned'}
                </span>
              </div>
              <div className="mt-3 flex items-center justify-between">
                <div className="flex -space-x-2">
                  {(team.members ?? []).slice(0, 5).map(({ user: member }) => (
                    <Avatar
                      key={member.id}
                      name={member.name}
                      avatarUrl={member.avatarUrl}
                      className="h-7 w-7 border-2 border-white text-xs"
                    />
                  ))}
                </div>
                <span className="text-xs text-slate-500">
                  {team.members?.length ?? 0} member{team.members?.length === 1 ? '' : 's'}
                </span>
              </div>
            </button>
          ))}
        </div>
      )}

      {showCreateModal && <TeamFormModal onClose={() => setShowCreateModal(false)} />}
      {selectedTeamId && (
        <TeamDetailModal teamId={selectedTeamId} onClose={() => setSelectedTeamId(null)} />
      )}
    </div>
  );
}
