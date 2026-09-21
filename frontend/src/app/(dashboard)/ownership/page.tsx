'use client';

import { useState } from 'react';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { useAuthStore } from '@/store/auth-store';
import { ModuleArea, Role } from '@/lib/types';
import { deleteModuleArea, fetchModuleAreas } from '@/lib/module-areas-api';
import { getErrorMessage } from '@/lib/error';
import { initials } from '@/lib/task-ui';
import { ModuleAreaFormModal } from '@/components/ownership/module-area-form-modal';
import { ConfirmDialog } from '@/components/ui/confirm-dialog';
import { Pencil, Plus, Trash2 } from 'lucide-react';

export default function OwnershipPage() {
  const user = useAuthStore((s) => s.user);
  const queryClient = useQueryClient();
  const canManage = user?.role === Role.ADMIN || user?.role === Role.TEAM_LEAD;

  const [modalOpen, setModalOpen] = useState(false);
  const [editing, setEditing] = useState<ModuleArea | null>(null);
  const [deleteTarget, setDeleteTarget] = useState<{ id: string; name: string } | null>(null);

  const areasQuery = useQuery({ queryKey: ['module-areas'], queryFn: fetchModuleAreas });

  const deleteMutation = useMutation({
    mutationFn: (id: string) => deleteModuleArea(id),
    onSuccess: () => {
      queryClient.invalidateQueries({ queryKey: ['module-areas'] });
      setDeleteTarget(null);
    },
  });

  return (
    <div>
      <div className="mb-6 flex items-start justify-between">
        <div>
          <h1 className="text-xl font-semibold tracking-tight text-slate-900">Ownership map</h1>
          <p className="mt-1 text-sm text-slate-500">
            Who owns each product area, and who supports it.
          </p>
        </div>
        {canManage && (
          <button
            type="button"
            onClick={() => {
              setEditing(null);
              setModalOpen(true);
            }}
            className="flex items-center gap-1.5 rounded-md bg-slate-900 px-4 py-2 text-sm font-medium text-white hover:bg-slate-800"
          >
            <Plus className="h-4 w-4" /> New area
          </button>
        )}
      </div>

      {areasQuery.isLoading && <p className="text-sm text-slate-500">Loading ownership map...</p>}
      {areasQuery.isError && (
        <div className="rounded-md border border-red-200 bg-red-50 px-3 py-2 text-sm text-red-700">
          {getErrorMessage(areasQuery.error, 'Failed to load the ownership map.')}
        </div>
      )}

      {areasQuery.data && areasQuery.data.length === 0 && (
        <div className="flex flex-col items-center justify-center rounded-lg border border-dashed border-slate-300 bg-white py-16 text-center">
          <p className="text-sm font-medium text-slate-900">No areas defined yet.</p>
          {canManage && (
            <p className="mt-1 text-sm text-slate-500">
              Add your product areas and assign clear owners.
            </p>
          )}
        </div>
      )}

      <div className="grid gap-4 sm:grid-cols-2">
        {areasQuery.data?.map((area) => (
          <div key={area.id} className="rounded-lg border border-slate-200 bg-white p-4 shadow-sm">
            <div className="flex items-start justify-between gap-2">
              <div>
                <h2 className="text-sm font-semibold text-slate-900">{area.name}</h2>
                {area.project && (
                  <p className="mt-0.5 text-xs text-slate-400">Project: {area.project.name}</p>
                )}
              </div>
              {canManage && (
                <div className="flex items-center gap-1">
                  <button
                    type="button"
                    onClick={() => {
                      setEditing(area);
                      setModalOpen(true);
                    }}
                    className="rounded-md p-1.5 text-slate-400 hover:bg-slate-100 hover:text-slate-700"
                    title="Edit area"
                  >
                    <Pencil className="h-4 w-4" />
                  </button>
                  <button
                    type="button"
                    onClick={() => setDeleteTarget({ id: area.id, name: area.name })}
                    className="rounded-md p-1.5 text-slate-400 hover:bg-red-50 hover:text-red-600"
                    title="Delete area"
                  >
                    <Trash2 className="h-4 w-4" />
                  </button>
                </div>
              )}
            </div>

            {area.description && (
              <p className="mt-2 text-sm text-slate-600">{area.description}</p>
            )}

            <div className="mt-3">
              <p className="text-xs font-medium uppercase tracking-wide text-slate-400">Owner</p>
              {area.owner ? (
                <div className="mt-1 flex items-center gap-2">
                  <span className="flex h-6 w-6 items-center justify-center rounded-full bg-slate-900 text-[10px] font-medium text-white">
                    {initials(area.owner.name)}
                  </span>
                  <span className="text-sm text-slate-700">{area.owner.name}</span>
                </div>
              ) : (
                <p className="mt-1 text-sm text-slate-400">Unassigned</p>
              )}
            </div>

            <div className="mt-3">
              <p className="text-xs font-medium uppercase tracking-wide text-slate-400">
                Supporting ({area.members.length})
              </p>
              {area.members.length > 0 ? (
                <div className="mt-1 flex flex-wrap gap-1.5">
                  {area.members.map((m) => (
                    <span
                      key={m.id}
                      className="flex items-center gap-1 rounded-full bg-slate-100 px-2 py-0.5 text-xs text-slate-600"
                    >
                      <span className="flex h-4 w-4 items-center justify-center rounded-full bg-slate-300 text-[9px] font-medium text-white">
                        {initials(m.user?.name)}
                      </span>
                      {m.user?.name ?? 'Unknown'}
                    </span>
                  ))}
                </div>
              ) : (
                <p className="mt-1 text-sm text-slate-400">None</p>
              )}
            </div>
          </div>
        ))}
      </div>

      <ModuleAreaFormModal open={modalOpen} onClose={() => setModalOpen(false)} editing={editing} />
      <ConfirmDialog
        open={!!deleteTarget}
        title="Delete area"
        message={`Delete "${deleteTarget?.name ?? 'this area'}"? This only removes the ownership entry, not any tasks or projects.`}
        confirmLabel="Delete"
        danger
        pending={deleteMutation.isPending}
        onConfirm={() => {
          if (deleteTarget) deleteMutation.mutate(deleteTarget.id);
        }}
        onCancel={() => setDeleteTarget(null)}
      />
    </div>
  );
}
