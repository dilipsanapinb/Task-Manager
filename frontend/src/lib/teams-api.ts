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

export async function addTeamMember(teamId: string, userId: string): Promise<Team> {
  return apiClient.post(`/teams/${teamId}/members`, { userId }).then((r) => r.data);
}

export async function removeTeamMember(teamId: string, userId: string): Promise<Team> {
  return apiClient.delete(`/teams/${teamId}/members/${userId}`).then((r) => r.data);
}
