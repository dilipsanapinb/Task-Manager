import { apiClient } from '@/lib/api-client';
import type { User } from '@/lib/types';

export interface AuthResponse {
  accessToken: string;
  user: User;
}

export async function loginRequest(email: string, password: string): Promise<AuthResponse> {
  return apiClient.post('/auth/login', { email, password }).then((r) => r.data);
}

export async function registerRequest(
  email: string,
  password: string,
  name: string,
): Promise<AuthResponse> {
  return apiClient.post('/auth/register', { email, password, name }).then((r) => r.data);
}
