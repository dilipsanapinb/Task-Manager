import { SeniorityLevel } from '@/lib/types';

export const SENIORITY_LABELS: Record<SeniorityLevel, string> = {
  SENIOR: 'Senior',
  JUNIOR: 'Junior',
  INTERN: 'Intern',
};

export const SENIORITY_STYLES: Record<SeniorityLevel, string> = {
  SENIOR: 'bg-violet-100 text-violet-700',
  JUNIOR: 'bg-blue-100 text-blue-700',
  INTERN: 'bg-slate-100 text-slate-600',
};
