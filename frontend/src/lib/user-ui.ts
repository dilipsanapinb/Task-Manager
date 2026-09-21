import { DevelopmentStage, SeniorityLevel } from '@/lib/types';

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

export const DEVELOPMENT_STAGE_LABELS: Record<DevelopmentStage, string> = {
  DEPENDENT: 'Dependent',
  GUIDED: 'Guided',
  COLLABORATIVE: 'Collaborative',
  INDEPENDENT: 'Independent',
  MODULE_OWNER: 'Module owner',
};

// Ordered progression, cool -> warm as autonomy grows.
export const DEVELOPMENT_STAGE_STYLES: Record<DevelopmentStage, string> = {
  DEPENDENT: 'bg-slate-100 text-slate-600',
  GUIDED: 'bg-sky-100 text-sky-700',
  COLLABORATIVE: 'bg-teal-100 text-teal-700',
  INDEPENDENT: 'bg-emerald-100 text-emerald-700',
  MODULE_OWNER: 'bg-amber-100 text-amber-700',
};

export const DEVELOPMENT_STAGE_ORDER: DevelopmentStage[] = [
  'DEPENDENT',
  'GUIDED',
  'COLLABORATIVE',
  'INDEPENDENT',
  'MODULE_OWNER',
];
