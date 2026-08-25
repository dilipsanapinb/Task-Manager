'use client';

import { Suspense, useEffect, useState } from 'react';
import { useSearchParams } from 'next/navigation';
import { useQuery } from '@tanstack/react-query';
import { apiClient } from '@/lib/api-client';
import { Project, ProjectStatus, Role } from '@/lib/types';
import { useAuthStore } from '@/store/auth-store';
import { ProjectFormModal } from '@/components/projects/project-form-modal';
import { ProjectDetailModal } from '@/components/projects/project-detail-modal';
import { PRIORITY_STYLES } from '@/lib/task-ui';
import { Plus } from 'lucide-react';
import { format, parseISO } from 'date-fns';
import clsx from 'clsx';

const PROJECT_STATUS_STYLES: Record<ProjectStatus, string> = {
  PLANNED: 'bg-slate-100 text-slate-600',
  ACTIVE: 'bg-blue-100 text-blue-700',
  ON_HOLD: 'bg-amber-100 text-amber-700',
  COMPLETED: 'bg-green-100 text-green-700',
};

// useSearchParams (for the ?projectId= decision-queue deep link) opts this
// page out of static prerendering unless wrapped in Suspense — see Next.js
// docs for useSearchParams (same pattern as /tasks?taskId=).
export default function ProjectsPage() {
  return (
    <Suspense fallback={null}>
      <ProjectsBoard />
    </Suspense>
  );
}

function ProjectsBoard() {
  const searchParams = useSearchParams();
  const user = useAuthStore((s) => s.user);
  const [formOpen, setFormOpen] = useState(false);
  const [selectedId, setSelectedId] = useState<string | null>(null);

  // Deep link from the decision queue, e.g. /projects?projectId=abc123.
  useEffect(() => {
    const projectId = searchParams.get('projectId');
    if (projectId) {
      setSelectedId(projectId);
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  const projectsQuery = useQuery({
    queryKey: ['projects'],
    queryFn: async () => (await apiClient.get<Project[]>('/projects')).data,
  });

  // Anyone can view the page — results are already scoped server-side to
  // projects they own, manage, or are a member of (or ADMIN sees all).
  const canCreate = user?.role === Role.ADMIN || user?.role === Role.TEAM_LEAD;

  return (
    <div className="mx-auto flex max-w-6xl flex-col gap-6">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div>
          <h1 className="text-2xl font-semibold text-slate-900">Projects</h1>
          <p className="text-sm text-slate-500">Everything your team is building.</p>
        </div>
        {canCreate && (
          <button
            onClick={() => setFormOpen(true)}
            className="flex items-center gap-1.5 rounded-md bg-slate-900 px-4 py-2 text-sm font-medium text-white hover:bg-slate-800"
          >
            <Plus className="h-4 w-4" /> New Project
          </button>
        )}
      </div>

      {projectsQuery.isLoading && <p className="text-sm text-slate-500">Loading projects...</p>}
      {projectsQuery.isError && <p className="text-sm text-red-600">Couldn&apos;t load projects.</p>}

      {projectsQuery.data && projectsQuery.data.length === 0 && (
        <div className="rounded-lg border border-dashed border-slate-200 p-8 text-center text-sm text-slate-400">
          No projects yet. Create one to get started.
        </div>
      )}

      <div className="grid grid-cols-1 gap-4 sm:grid-cols-2 lg:grid-cols-3">
        {projectsQuery.data?.map((project) => (
          <button
            key={project.id}
            onClick={() => setSelectedId(project.id)}
            className="flex flex-col gap-3 rounded-lg border border-slate-200 bg-white p-4 text-left shadow-sm transition-shadow hover:shadow-md"
          >
            <div className="flex items-start justify-between gap-2">
              <h2 className="text-sm font-semibold text-slate-900">{project.name}</h2>
              <span
                className={clsx(
                  'shrink-0 rounded-full px-2 py-0.5 text-[11px] font-medium',
                  PROJECT_STATUS_STYLES[project.status],
                )}
              >
                {project.status}
              </span>
            </div>
            {project.description && (
              <p className="line-clamp-2 text-xs text-slate-500">{project.description}</p>
            )}
            <div className="flex items-center gap-2">
              <span
                className={clsx(
                  'rounded-full px-2 py-0.5 text-[11px] font-medium',
                  PRIORITY_STYLES[project.priority],
                )}
              >
                {project.priority}
              </span>
              {project.dueDate && (
                <span className="text-[11px] text-slate-500">
                  Due {format(parseISO(project.dueDate), 'MMM d, yyyy')}
                </span>
              )}
            </div>
            <div>
              <div className="mb-1 flex items-center justify-between text-[11px] text-slate-500">
                <span>Progress</span>
                <span>{project.progress}%</span>
              </div>
              <div className="h-1.5 w-full rounded-full bg-slate-100">
                <div
                  className="h-1.5 rounded-full bg-slate-900"
                  style={{ width: `${Math.min(100, Math.max(0, project.progress))}%` }}
                />
              </div>
            </div>
            <p className="text-[11px] text-slate-500">Owner: {project.owner?.name ?? 'Unassigned'}</p>
          </button>
        ))}
      </div>

      <ProjectFormModal open={formOpen} onClose={() => setFormOpen(false)} />
      <ProjectDetailModal projectId={selectedId} onClose={() => setSelectedId(null)} />
    </div>
  );
}
