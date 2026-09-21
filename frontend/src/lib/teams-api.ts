import { apiClient } from '@/lib/api-client';
import type { Team } from '@/lib/types';

export interface CreateTeamInput {
  name: string;
  description?: string;
  leadId?: string;
}

export interface UpdateTeamInput {
  name?: string;
  description?: string;
  leadId?: string;
}

export async function fetchTeams(): Promise<Team[]> {
  return apiClient.get('/teams').then((r) => r.data);
}

export async function fetchTeam(id: string): Promise<Team> {
  return apiClient.get(`/teams/${id}`).then((r) => r.data);
}

export async function createTeam(input: CreateTeamInput): Promise<Team> {
  return apiClient.post('/teams', input).then((r) => r.data);
}

export async function updateTeam(id: string, input: UpdateTeamInput): Promise<Team> {
  return apiClient.patch(`/teams/${id}`, input).then((r) => r.data);
}

export interface DeleteTeamResult {
  id: string;
  name: string;
  /** Projects that were unassigned from the team rather than deleted. */
  detachedProjects: number;
  /** Tasks that were unassigned from the team rather than deleted. */
  detachedTasks: number;
  /** Membership rows removed. The user accounts themselves are kept. */
  removedMemberships: number;
}

export async function deleteTeam(id: string): Promise<DeleteTeamResult> {
  return apiClient.delete(`/teams/${id}`).then((r) => r.data);
}

export async function addTeamMember(teamId: string, userId: string): Promise<Team> {
  return apiClient.post(`/teams/${teamId}/members`, { userId }).then((r) => r.data);
}

export async function removeTeamMember(teamId: string, userId: string): Promise<Team> {
  return apiClient.delete(`/teams/${teamId}/members/${userId}`).then((r) => r.data);
}
