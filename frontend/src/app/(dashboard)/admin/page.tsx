'use client';

import { useMemo, useState } from 'react';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { useAuthStore } from '@/store/auth-store';
import { Role, User } from '@/lib/types';
import { fetchAdminDashboardSummary } from '@/lib/admin-api';
import { deactivateUser } from '@/lib/users-api';
import { getErrorMessage } from '@/lib/error';
import { StatTile } from '@/components/admin/stat-tile';
import { TYPE_LABELS } from '@/lib/task-ui';
import { SENIORITY_LABELS, SENIORITY_STYLES } from '@/lib/user-ui';
import { WorkloadBar } from '@/components/admin/workload-bar';
import { DecisionQueue } from '@/components/admin/decision-queue';
import { DailyBriefing } from '@/components/admin/daily-briefing';
import { ThroughputSection } from '@/components/admin/throughput-section';
import { RebalanceCard } from '@/components/admin/rebalance-card';
import { UserFormModal } from '@/components/admin/user-form-modal';
import { ResetPasswordModal } from '@/components/admin/reset-password-modal';
import { CustomRolesModal } from '@/components/admin/custom-roles-modal';
import { TeamProgressSection } from '@/components/admin/team-progress-section';
import { ConfirmDialog } from '@/components/ui/confirm-dialog';
import { KeyRound, Pencil, ShieldCheck, Trash2, UserPlus } from 'lucide-react';
import clsx from 'clsx';

export default function AdminOverviewPage() {
  const user = useAuthStore((s) => s.user);
  const queryClient = useQueryClient();
  const [search, setSearch] = useState('');
  const [userModalOpen, setUserModalOpen] = useState(false);
  const [customRolesModalOpen, setCustomRolesModalOpen] = useState(false);
  const [editingUser, setEditingUser] = useState<Pick<
    User,
    'id' | 'name' | 'role' | 'managerId' | 'seniority' | 'customRoleId'
  > | null>(null);
  const [deactivateTarget, setDeactivateTarget] = useState<{ id: string; name: string } | null>(null);
  const [resetPasswordTarget, setResetPasswordTarget] = useState<{ id: string; name: string } | null>(null);

  const summaryQuery = useQuery({
    queryKey: ['dashboard', 'admin'],
    queryFn: fetchAdminDashboardSummary,
  });

  const deactivateMutation = useMutation({
    mutationFn: deactivateUser,
    onSuccess: () => {
      queryClient.invalidateQueries({ queryKey: ['dashboard', 'admin'] });
    },
  });

  const members = useMemo(() => summaryQuery.data?.members ?? [], [summaryQuery.data]);
  const maxWorkload = Math.max(1, ...members.map((m) => m.workloadScore));
  const managerNameById = useMemo(
    () => new Map(members.map((m) => [m.user.id, m.user.name])),
    [members],
  );

  const filteredSorted = useMemo(() => {
    const query = search.trim().toLowerCase();
    return [...members]
      .filter((m) => !query || m.user.name.toLowerCase().includes(query))
      .sort((a, b) => b.workloadScore - a.workloadScore);
  }, [members, search]);

  if (user?.role === Role.MEMBER) {
    return (
      <div className="flex h-full items-center justify-center text-sm text-slate-500">
        You don&apos;t have access to this page.
      </div>
    );
  }

  return (
    <div>
      <div className="mb-6 flex items-start justify-between">
        <div>
          <h1 className="text-xl font-semibold tracking-tight text-slate-900">Admin Overview</h1>
          <p className="mt-1 text-sm text-slate-500">
            Who is working on what, and where workload is unbalanced.
          </p>
        </div>
        {user?.role === Role.ADMIN && (
          <div className="flex items-center gap-2">
            <button
              type="button"
              onClick={() => setCustomRolesModalOpen(true)}
              className="flex items-center gap-1.5 rounded-md border border-slate-200 px-4 py-2 text-sm font-medium text-slate-600 hover:bg-slate-50"
            >
              <ShieldCheck className="h-4 w-4" /> Manage roles
            </button>
            <button
              type="button"
              onClick={() => {
                setEditingUser(null);
                setUserModalOpen(true);
              }}
              className="flex items-center gap-1.5 rounded-md bg-slate-900 px-4 py-2 text-sm font-medium text-white hover:bg-slate-800"
            >
              <UserPlus className="h-4 w-4" /> Add User
            </button>
          </div>
        )}
      </div>

      <div className="mb-6">
        <DecisionQueue />
      </div>

      <div className="mb-6">
        <DailyBriefing />
      </div>

      {summaryQuery.isLoading && <p className="text-sm text-slate-500">Loading overview...</p>}
      {summaryQuery.isError && (
        <div className="rounded-md border border-red-200 bg-red-50 px-3 py-2 text-sm text-red-700">
          {getErrorMessage(summaryQuery.error, 'Failed to load admin overview.')}
        </div>
      )}

      {summaryQuery.data && (
        <>
          <div className="mb-6 grid grid-cols-2 gap-4 sm:grid-cols-4">
            <StatTile label="Active" value={summaryQuery.data.totals.active} />
            <StatTile label="Completed" value={summaryQuery.data.totals.completed} />
            <StatTile label="Blocked" value={summaryQuery.data.totals.blocked} tone="amber" />
            <StatTile label="Overdue" value={summaryQuery.data.totals.overdue} tone="red" />
          </div>

          <div className="mb-6">
            <h2 className="mb-2 text-xs font-semibold uppercase tracking-wide text-slate-500">
              Capacity by type
            </h2>
            <div className="grid grid-cols-2 gap-4 sm:grid-cols-4">
              {summaryQuery.data.capacityByType.map((c) => (
                <StatTile
                  key={c.type}
                  label={TYPE_LABELS[c.type]}
                  value={c.activeCount}
                  tone={c.type === 'BUG' ? 'red' : 'default'}
                />
              ))}
            </div>
          </div>

          <div className="mb-6">
            <h2 className="mb-2 text-xs font-semibold uppercase tracking-wide text-slate-500">
              Progress by team
            </h2>
            <TeamProgressSection />
          </div>

          <div className="mb-4">
            <input
              type="text"
              value={search}
              onChange={(event) => setSearch(event.target.value)}
              placeholder="Search members by name..."
              className="w-full max-w-sm rounded-md border border-slate-300 px-3 py-2 text-sm text-slate-900 placeholder:text-slate-400 focus:border-slate-500 focus:outline-none focus:ring-1 focus:ring-slate-500"
            />
          </div>

          {deactivateMutation.isError && (
            <div className="mb-4 rounded-md border border-red-200 bg-red-50 px-3 py-2 text-sm text-red-700">
              {getErrorMessage(deactivateMutation.error, 'Failed to deactivate user.')}
            </div>
          )}

          <div className="overflow-x-auto rounded-lg border border-slate-200 bg-white shadow-sm">
            <table className="w-full text-left text-sm">
              <thead className="border-b border-slate-200 bg-slate-50 text-xs uppercase tracking-wide text-slate-500">
                <tr>
                  <th className="px-4 py-3 font-medium">Member</th>
                  <th className="px-4 py-3 font-medium">Role</th>
                  <th className="px-4 py-3 font-medium">Seniority</th>
                  <th className="px-4 py-3 font-medium">Manager</th>
                  <th className="px-4 py-3 text-right font-medium">Active</th>
                  <th className="px-4 py-3 text-right font-medium">Completed</th>
                  <th className="px-4 py-3 text-right font-medium">Blocked</th>
                  <th className="px-4 py-3 text-right font-medium">Overdue</th>
                  <th className="px-4 py-3 font-medium">Workload</th>
                  {user?.role === Role.ADMIN && <th className="px-4 py-3 font-medium" />}
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-100">
                {filteredSorted.map((m) => (
                  <tr key={m.user.id} className="hover:bg-slate-50">
                    <td className="px-4 py-3 font-medium whitespace-nowrap text-slate-900">
                      {m.user.name}
                    </td>
                    <td className="px-4 py-3 whitespace-nowrap text-slate-500">
                      {m.user.customRole ? (
                        <div>
                          <div>{m.user.customRole.name}</div>
                          <div className="text-xs text-slate-400">{m.user.customRole.tier}</div>
                        </div>
                      ) : (
                        m.user.role
                      )}
                    </td>
                    <td className="px-4 py-3 whitespace-nowrap">
                      {m.user.seniority ? (
                        <span
                          className={clsx(
                            'rounded-full px-2 py-0.5 text-[11px] font-medium',
                            SENIORITY_STYLES[m.user.seniority],
                          )}
                        >
                          {SENIORITY_LABELS[m.user.seniority]}
                        </span>
                      ) : (
                        <span className="text-slate-300">—</span>
                      )}
                    </td>
                    <td className="px-4 py-3 whitespace-nowrap text-slate-500">
                      {(m.user.managerId && managerNameById.get(m.user.managerId)) || (
                        <span className="text-slate-300">—</span>
                      )}
                    </td>
                    <td className="px-4 py-3 text-right text-slate-700">{m.activeCount}</td>
                    <td className="px-4 py-3 text-right text-slate-700">{m.completedCount}</td>
                    <td
                      className={`px-4 py-3 text-right font-medium ${
                        m.blockedCount > 0 ? 'text-amber-600' : 'text-slate-400'
                      }`}
                    >
                      {m.blockedCount}
                    </td>
                    <td
                      className={`px-4 py-3 text-right font-medium ${
                        m.overdueCount > 0 ? 'text-red-600' : 'text-slate-400'
                      }`}
                    >
                      {m.overdueCount}
                    </td>
                    <td className="px-4 py-3">
                      <WorkloadBar score={m.workloadScore} max={maxWorkload} />
                    </td>
                    {user?.role === Role.ADMIN && (
                      <td className="px-4 py-3 text-right">
                        <div className="flex items-center justify-end gap-1">
                          <button
                            type="button"
                            onClick={() => {
                              setEditingUser(m.user);
                              setUserModalOpen(true);
                            }}
                            className="rounded-md p-1.5 text-slate-400 hover:bg-slate-100 hover:text-slate-700"
                            aria-label={`Edit ${m.user.name}`}
                            title="Edit user"
                          >
                            <Pencil className="h-4 w-4" />
                          </button>
                          <button
                            type="button"
                            onClick={() =>
                              setResetPasswordTarget({ id: m.user.id, name: m.user.name })
                            }
                            className="rounded-md p-1.5 text-slate-400 hover:bg-slate-100 hover:text-slate-700"
                            aria-label={`Reset password for ${m.user.name}`}
                            title="Reset password"
                          >
                            <KeyRound className="h-4 w-4" />
                          </button>
                          {m.user.id !== user.id && (
                            <button
                              type="button"
                              onClick={() => setDeactivateTarget({ id: m.user.id, name: m.user.name })}
                              disabled={deactivateMutation.isPending}
                              className="rounded-md p-1.5 text-slate-400 hover:bg-red-50 hover:text-red-600 disabled:opacity-50"
                              aria-label={`Deactivate ${m.user.name}`}
                              title="Deactivate user"
                            >
                              <Trash2 className="h-4 w-4" />
                            </button>
                          )}
                        </div>
                      </td>
                    )}
                  </tr>
                ))}
                {filteredSorted.length === 0 && (
                  <tr>
                    <td colSpan={10} className="px-4 py-8 text-center text-sm text-slate-400">
                      No members match your search.
                    </td>
                  </tr>
                )}
              </tbody>
            </table>
          </div>

          <div className="mt-6">
            <RebalanceCard />
          </div>

          <div className="mt-6">
            <ThroughputSection />
          </div>
        </>
      )}

      <UserFormModal
        open={userModalOpen}
        onClose={() => setUserModalOpen(false)}
        editing={editingUser}
      />
      <CustomRolesModal
        open={customRolesModalOpen}
        onClose={() => setCustomRolesModalOpen(false)}
      />
      <ResetPasswordModal
        open={!!resetPasswordTarget}
        onClose={() => setResetPasswordTarget(null)}
        target={resetPasswordTarget}
      />
      <ConfirmDialog
        open={!!deactivateTarget}
        title="Deactivate user"
        message={`Deactivate ${deactivateTarget?.name ?? 'this user'}? They'll be logged out and can no longer sign in. Their existing tasks and history stay intact.`}
        confirmLabel="Deactivate"
        danger
        pending={deactivateMutation.isPending}
        onConfirm={() => {
          if (deactivateTarget) {
            deactivateMutation.mutate(deactivateTarget.id, {
              onSuccess: () => setDeactivateTarget(null),
            });
          }
        }}
        onCancel={() => setDeactivateTarget(null)}
      />
    </div>
  );
}
