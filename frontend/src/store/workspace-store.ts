import { create } from 'zustand';
import { persist } from 'zustand/middleware';

/**
 * The "current workspace" override. When set, the API client sends it as the
 * X-Workspace-Id header so the user works in that workspace instead of their
 * home one. Admins may pick any workspace; everyone else only one they're a
 * member of (the backend ignores anything else). Null means home.
 */
interface WorkspaceState {
  currentWorkspaceId: string | null;
  setCurrentWorkspaceId: (id: string | null) => void;
}

export const useWorkspaceStore = create<WorkspaceState>()(
  persist(
    (set) => ({
      currentWorkspaceId: null,
      setCurrentWorkspaceId: (id) => set({ currentWorkspaceId: id }),
    }),
    { name: 'teampulse-workspace' },
  ),
);
