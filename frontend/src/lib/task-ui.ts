import { BlockerCategory, BugSeverity, Priority, Task, TaskStatus, TaskType } from '@/lib/types';

/**
 * Where a task sits between being handed to a manager and someone actually
 * doing it:
 *   awaiting  — handed over, but nobody is on it yet
 *   self      — the manager took it on themselves
 *   delegated — passed on to someone else
 *   none      — no manager, so there's nothing to hand on
 * Derived from the assignees rather than stored, so it can never drift out of
 * step with who is actually on the task.
 */
export type DelegationState = 'awaiting' | 'self' | 'delegated' | 'none';

export function delegationState(task: Task): DelegationState {
  if (!task.managerId) return 'none';
  const assignees = task.assignees ?? [];
  if (assignees.length === 0) return 'awaiting';
  return assignees.every((a) => a.userId === task.managerId) ? 'self' : 'delegated';
}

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
  RESEARCH: 'Research',
};

export const TYPE_STYLES: Record<TaskType, string> = {
  TASK: 'bg-slate-100 text-slate-600',
  FEATURE: 'bg-blue-100 text-blue-700',
  BUG: 'bg-red-100 text-red-700',
  CHANGE: 'bg-violet-100 text-violet-700',
  RESEARCH: 'bg-teal-100 text-teal-700',
};

export const TYPE_ORDER: TaskType[] = ['TASK', 'FEATURE', 'BUG', 'CHANGE', 'RESEARCH'];

export const BLOCKER_CATEGORY_LABELS: Record<BlockerCategory, string> = {
  CLARITY: 'Unclear requirements',
  TECHNICAL: 'Technical difficulty',
  DEPENDENCY: 'External dependency',
  CONTEXT_SWITCHING: 'Context switching',
  CONFIDENCE: 'Needs confidence/guidance',
  OTHER: 'Other',
};

export const BLOCKER_CATEGORY_ORDER: BlockerCategory[] = [
  'CLARITY',
  'TECHNICAL',
  'DEPENDENCY',
  'CONTEXT_SWITCHING',
  'CONFIDENCE',
  'OTHER',
];

// Markdown scaffold inserted into a research task's description — the team
// plan's research framework (section 12) as fillable headings.
export const RESEARCH_TEMPLATE = `## Problem
_What problem are we trying to solve?_

## Existing solutions
_How do competitors or open-source projects solve this?_

## Possible approaches
_Describe the different technical approaches._

## Technical analysis
_Architecture, technology, dependencies, complexity, implementation effort._

## Advantages
_Benefits of each approach._

## Limitations
_Risks, disadvantages, implementation challenges._

## Recommendation
_The most suitable approach and why._

## Proof of concept
_Where appropriate, link or describe a small PoC._`;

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
  RESEARCH: 'Research',
  IN_PROGRESS: 'In Progress',
  BLOCKED: 'Blocked',
  REVIEW: 'Review',
  TESTING: 'Testing',
  DONE: 'Done',
};

export const STATUS_ORDER: TaskStatus[] = [
  'BACKLOG',
  'TODO',
  'RESEARCH',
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
