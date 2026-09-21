import axios from 'axios';
import { useAuthStore } from '@/store/auth-store';
import { useWorkspaceStore } from '@/store/workspace-store';

const API_PORT = 5001;

/**
 * Targets the backend on whatever host the page was actually loaded from —
 * localhost when developing on this machine, but also
 * http://192.168.1.x:5001 when someone opens the app from another device on
 * the same wifi network. A build-time NEXT_PUBLIC_API_URL would bake in
 * "localhost" and silently break for every other device on the LAN.
 */
export function resolveApiBaseUrl(): string {
  if (typeof window !== 'undefined') {
    return `${window.location.protocol}//${window.location.hostname}:${API_PORT}/api`;
  }
  return process.env.NEXT_PUBLIC_API_URL ?? `http://localhost:${API_PORT}/api`;
}

export const apiClient = axios.create({
  baseURL: resolveApiBaseUrl(),
});

apiClient.interceptors.request.use((config) => {
  const token = useAuthStore.getState().token;
  if (token) {
    config.headers.Authorization = `Bearer ${token}`;
  }
  // Admin workspace switcher: when an admin has selected another workspace,
  // send it so the backend scopes this request there. Ignored server-side
  // for non-admins, so it's harmless to send.
  const workspaceId = useWorkspaceStore.getState().currentWorkspaceId;
  if (workspaceId) {
    config.headers['X-Workspace-Id'] = workspaceId;
  }
  return config;
});

apiClient.interceptors.response.use(
  (response) => response,
  (error) => {
    if (error.response?.status === 401) {
      useAuthStore.getState().logout();
      if (typeof window !== 'undefined') {
        window.location.href = '/login';
      }
    }
    return Promise.reject(error);
  },
);
