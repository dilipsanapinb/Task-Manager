import { BugSeverity, Priority, TaskStatus, TaskType } from '@/lib/types';

export const PRIORITY_STYLES: Record<Priority, string> = {
  LOW: 'bg-slate-100 text-slate-600',
  MEDIUM: 'bg-blue-100 text-blue-700',
  HIGH: 'bg-amber-100 text-amber-700',
  CRITICAL: 'bg-red-100 text-red-700',
};

export const SEVERITY_LABELS: Record<BugSeverity, string> = {
  SEV1: 'SEV1',
  SEV2: 'SEV2',
  SEV3: 'SEV3',
  SEV4: 'SEV4',
};

// SEV1 (darkest/most urgent) -> SEV4 (lightest), same gradient idea as DUE_STYLES.
export const SEVERITY_STYLES: Record<BugSeverity, string> = {
  SEV1: 'bg-red-600 text-white',
  SEV2: 'bg-red-100 text-red-700',
  SEV3: 'bg-amber-100 text-amber-700',
  SEV4: 'bg-slate-100 text-slate-600',
};

export const SEVERITY_ORDER: BugSeverity[] = ['SEV1', 'SEV2', 'SEV3', 'SEV4'];

export const TYPE_LABELS: Record<TaskType, string> = {
  TASK: 'Task',
  FEATURE: 'Feature',
  BUG: 'Bug',
  CHANGE: 'Change',
};

export const TYPE_STYLES: Record<TaskType, string> = {
  TASK: 'bg-slate-100 text-slate-600',
  FEATURE: 'bg-blue-100 text-blue-700',
  BUG: 'bg-red-100 text-red-700',
  CHANGE: 'bg-violet-100 text-violet-700',
};

export const TYPE_ORDER: TaskType[] = ['TASK', 'FEATURE', 'BUG', 'CHANGE'];

// End-date urgency tone, computed from how many days are left until the due
// date (relative to local midnight). Overdue → dark red, due today/tomorrow →
// red, within a week → yellow, further out → green.
export type DueTone = 'neutral' | 'green' | 'yellow' | 'red' | 'darkred';

export function dueTone(due: Date, status: TaskStatus): DueTone {
  if (status === 'DONE') return 'neutral';
  const now = new Date();
  const today = new Date(now.getFullYear(), now.getMonth(), now.getDate());
  const dueDay = new Date(due.getFullYear(), due.getMonth(), due.getDate());
  const daysLeft = Math.round((dueDay.getTime() - today.getTime()) / 86400000);
  if (daysLeft < 0) return 'darkred';
  if (daysLeft <= 1) return 'red';
  if (daysLeft <= 7) return 'yellow';
  return 'green';
}

export const DUE_STYLES: Record<DueTone, string> = {
  neutral: 'bg-slate-100 text-slate-600',
  green: 'bg-green-100 text-green-700',
  yellow: 'bg-amber-100 text-amber-700',
  red: 'bg-red-100 text-red-600',
  darkred: 'bg-red-600 text-white',
};

export const STATUS_LABELS: Record<TaskStatus, string> = {
  BACKLOG: 'Backlog',
  TODO: 'To Do',
  IN_PROGRESS: 'In Progress',
  BLOCKED: 'Blocked',
  REVIEW: 'Review',
  TESTING: 'Testing',
  DONE: 'Done',
};

export const STATUS_ORDER: TaskStatus[] = [
  'BACKLOG',
  'TODO',
  'IN_PROGRESS',
  'BLOCKED',
  'REVIEW',
  'TESTING',
  'DONE',
];

export const PRIORITY_ORDER: Priority[] = ['LOW', 'MEDIUM', 'HIGH', 'CRITICAL'];

export function initials(name?: string | null): string {
  if (!name) return '?';
  const parts = name.trim().split(/\s+/).filter(Boolean);
  if (parts.length === 0) return '?';
  if (parts.length === 1) return parts[0].slice(0, 2).toUpperCase();
  return (parts[0][0] + parts[parts.length - 1][0]).toUpperCase();
}
