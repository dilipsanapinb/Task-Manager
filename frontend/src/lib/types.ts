export const Role = {
  ADMIN: 'ADMIN',
  TEAM_LEAD: 'TEAM_LEAD',
  MEMBER: 'MEMBER',
  REVIEWER: 'REVIEWER',
} as const;
export type Role = (typeof Role)[keyof typeof Role];

// Skill/experience level — separate from Role (a permission level).
export const SeniorityLevel = {
  SENIOR: 'SENIOR',
  JUNIOR: 'JUNIOR',
  INTERN: 'INTERN',
} as const;
export type SeniorityLevel = (typeof SeniorityLevel)[keyof typeof SeniorityLevel];

// Growth/progression stage — how much supervision a person needs. Separate
// from both Role and SeniorityLevel.
export const DevelopmentStage = {
  DEPENDENT: 'DEPENDENT',
  GUIDED: 'GUIDED',
  COLLABORATIVE: 'COLLABORATIVE',
  INDEPENDENT: 'INDEPENDENT',
  MODULE_OWNER: 'MODULE_OWNER',
} as const;
export type DevelopmentStage = (typeof DevelopmentStage)[keyof typeof DevelopmentStage];

export const ChangeApproval = {
  PENDING: 'PENDING',
  APPROVED: 'APPROVED',
  REJECTED: 'REJECTED',
} as const;
export type ChangeApproval = (typeof ChangeApproval)[keyof typeof ChangeApproval];

export const BugSeverity = {
  SEV1: 'SEV1',
  SEV2: 'SEV2',
  SEV3: 'SEV3',
  SEV4: 'SEV4',
} as const;
export type BugSeverity = (typeof BugSeverity)[keyof typeof BugSeverity];

export const TaskType = {
  TASK: 'TASK',
  FEATURE: 'FEATURE',
  BUG: 'BUG',
  CHANGE: 'CHANGE',
  RESEARCH: 'RESEARCH',
} as const;
export type TaskType = (typeof TaskType)[keyof typeof TaskType];

// Why a task is stuck — captured when moving to BLOCKED.
export const BlockerCategory = {
  CLARITY: 'CLARITY',
  TECHNICAL: 'TECHNICAL',
  DEPENDENCY: 'DEPENDENCY',
  CONTEXT_SWITCHING: 'CONTEXT_SWITCHING',
  CONFIDENCE: 'CONFIDENCE',
  OTHER: 'OTHER',
} as const;
export type BlockerCategory = (typeof BlockerCategory)[keyof typeof BlockerCategory];

export const TaskStatus = {
  BACKLOG: 'BACKLOG',
  TODO: 'TODO',
  RESEARCH: 'RESEARCH',
  IN_PROGRESS: 'IN_PROGRESS',
  BLOCKED: 'BLOCKED',
  REVIEW: 'REVIEW',
  TESTING: 'TESTING',
  DONE: 'DONE',
} as const;
export type TaskStatus = (typeof TaskStatus)[keyof typeof TaskStatus];

export const Priority = {
  LOW: 'LOW',
  MEDIUM: 'MEDIUM',
  HIGH: 'HIGH',
  CRITICAL: 'CRITICAL',
} as const;
export type Priority = (typeof Priority)[keyof typeof Priority];

export const ProjectStatus = {
  PLANNED: 'PLANNED',
  ACTIVE: 'ACTIVE',
  ON_HOLD: 'ON_HOLD',
  COMPLETED: 'COMPLETED',
} as const;
export type ProjectStatus = (typeof ProjectStatus)[keyof typeof ProjectStatus];

export interface CustomRole {
  id: string;
  name: string;
  tier: Role;
  createdAt: string;
  updatedAt: string;
}

export interface Workspace {
  id: string;
  name: string;
  slug: string;
  isDefault: boolean;
  /** Whether tasks here carry a Definition of Done checklist. Opt-in per workspace. */
  requireDefinitionOfDone?: boolean;
  createdAt: string;
  updatedAt: string;
  _count?: { members: number };
}

export interface User {
  id: string;
  email: string;
  name: string;
  role: Role;
  customRoleId: string | null;
  customRole?: CustomRole | null;
  seniority: SeniorityLevel | null;
  developmentStage: DevelopmentStage | null;
  workspaceId: string;
  workspace?: { id: string; name: string; slug: string } | null;
  /** Every workspace the user belongs to (always includes the home one). */
  workspaceMemberships?: { workspace: { id: string; name: string; slug: string } }[];
  avatarUrl: string | null;
  skills: string[];
  isActive: boolean;
  managerId: string | null;
  createdAt: string;
  updatedAt: string;
}

export interface Team {
  id: string;
  name: string;
  description: string | null;
  leadId: string | null;
  lead?: User | null;
  members?: { user: User }[];
  createdAt: string;
  updatedAt: string;
}

export interface Project {
  id: string;
  name: string;
  description: string | null;
  status: ProjectStatus;
  priority: Priority;
  startDate: string | null;
  dueDate: string | null;
  progress: number;
  ownerId: string;
  owner?: User;
  teamId: string | null;
  team?: Team | null;
  members?: { user: User }[];
  createdAt: string;
  updatedAt: string;
}

export interface TaskTag {
  id: string;
  taskId: string;
  name: string;
}

export interface TaskChecklistItem {
  id: string;
  taskId: string;
  label: string;
  isDone: boolean;
  position: number;
  createdAt: string;
  updatedAt: string;
}

export interface TaskSpecDraft {
  background: string;
  acceptanceCriteria: string;
  dependencies: string;
  testingNotes: string;
  tooVagueForIntern: boolean;
  vaguenessReason: string | null;
}

export interface TaskBreakdown {
  subtasks: { title: string; acceptanceCriteria: string }[];
  note: string | null;
}

export interface DodCheckResult {
  verdict: 'READY' | 'NOT_READY';
  gaps: string[];
  summary: string;
}

export const GrowthSignal = {
  READY_TO_ADVANCE: 'READY_TO_ADVANCE',
  ON_TRACK: 'ON_TRACK',
  NEEDS_SUPPORT: 'NEEDS_SUPPORT',
} as const;
export type GrowthSignal = (typeof GrowthSignal)[keyof typeof GrowthSignal];

export interface GrowthSignalMember {
  user: {
    id: string;
    name: string;
    seniority: SeniorityLevel | null;
    developmentStage: DevelopmentStage | null;
  };
  stats: {
    completedLast30: number;
    activeCount: number;
    blockedCount: number;
    stalledCount: number;
    overdueCount: number;
    dailyUpdateCount: number;
  };
  signal: GrowthSignal;
  rationale: string;
}

export interface GrowthSignalsResult {
  generatedAt: string;
  members: GrowthSignalMember[];
}

export interface TaskComment {
  id: string;
  taskId: string;
  userId: string;
  user?: User;
  content: string;
  createdAt: string;
}

export interface TaskActivity {
  id: string;
  taskId: string;
  userId: string | null;
  user?: User | null;
  action: string;
  field: string | null;
  oldValue: string | null;
  newValue: string | null;
  note: string | null;
  source: 'USER' | 'AI';
  createdAt: string;
}

export interface StatusChangeEntry {
  id: string;
  task: { id: string; sequenceNumber: number; title: string };
  oldValue: string | null;
  newValue: string | null;
  note: string | null;
  user: { id: string; name: string } | null;
  createdAt: string;
}

export interface Task {
  id: string;
  sequenceNumber: number;
  title: string;
  description: string | null;
  background: string | null;
  acceptanceCriteria: string | null;
  dependencies: string | null;
  testingNotes: string | null;
  pullRequestUrl: string | null;
  status: TaskStatus;
  priority: Priority;
  type: TaskType;
  severity: BugSeverity | null;
  projectId: string | null;
  project?: Project | null;
  // Team-level assignment — every member of this team can see the task,
  // separate from (and in addition to) the individual assignees below.
  teamId: string | null;
  team?: { id: string; name: string } | null;
  assignees: { userId: string; user: User }[];
  creatorId: string;
  creator?: User;
  managerId: string | null;
  manager?: User | null;
  parentTaskId: string | null;
  parentTask?: { id: string; title: string } | null;
  subtasks?: Task[];
  _count?: { subtasks: number };
  startDate: string | null;
  dueDate: string | null;
  estimatedEffort: number | null;
  blockedReason: string | null;
  blockerCategory: BlockerCategory | null;
  aiGenerated: boolean;
  aiConfidence: number | null;
  isChangeRequest: boolean;
  approvalStatus: ChangeApproval | null;
  tags?: TaskTag[];
  checklistItems?: TaskChecklistItem[];
  /** Sent on task detail so the UI can tell whether Definition of Done applies here. */
  workspace?: { requireDefinitionOfDone: boolean } | null;
  comments?: TaskComment[];
  activities?: TaskActivity[];
  createdAt: string;
  updatedAt: string;
}

export interface AiExtractedTask {
  intent: 'CREATE_TASK' | 'UPDATE_TASK' | 'UNKNOWN';
  title: string;
  assignee: string | null;
  assigneeId: string | null;
  priority: Priority | null;
  dueDate: string | null;
  projectId: string | null;
  confidence: number;
  duplicateCandidates: Task[];
  clarificationNeeded: string | null;
}

export type BulkExtractedTask = Omit<AiExtractedTask, 'projectId'> & {
  projectId: null;
};

export interface BulkExtractResult {
  aiInteractionId: string;
  tasks: BulkExtractedTask[];
}

export interface DashboardSummary {
  today: Task[];
  upcoming: Task[];
  overdue: Task[];
  inProgress: Task[];
  blocked: Task[];
  completedThisWeek: number;
}

export interface AdminDashboardSummary {
  members: {
    user: User;
    activeCount: number;
    completedCount: number;
    blockedCount: number;
    overdueCount: number;
    workloadScore: number;
  }[];
  totals: {
    active: number;
    completed: number;
    blocked: number;
    overdue: number;
  };
  capacityByType: { type: TaskType; activeCount: number; workloadScore: number }[];
}

export interface TeamProgress {
  team: { id: string; name: string; lead: { id: string; name: string } | null };
  memberCount: number;
  active: number;
  completed: number;
  blocked: number;
  overdue: number;
  workloadScore: number;
  completionRate: number | null;
}

export interface PersonBlockers {
  user: { id: string; name: string; seniority: SeniorityLevel | null };
  blockers: {
    taskId: string;
    sequenceNumber: number;
    title: string;
    reason: string | null;
    category: BlockerCategory | null;
    blockedHours: number;
    project: { id: string; name: string } | null;
  }[];
}

export interface ModuleAreaMember {
  id: string;
  moduleAreaId: string;
  userId: string;
  user?: Pick<User, 'id' | 'name' | 'email' | 'avatarUrl' | 'seniority'>;
}

export interface ModuleArea {
  id: string;
  name: string;
  description: string | null;
  ownerId: string | null;
  owner?: Pick<User, 'id' | 'name' | 'email' | 'avatarUrl' | 'seniority'> | null;
  projectId: string | null;
  project?: { id: string; name: string } | null;
  members: ModuleAreaMember[];
  createdAt: string;
  updatedAt: string;
}

export const AdminOverviewRange = {
  TODAY: 'TODAY',
  TOMORROW: 'TOMORROW',
  THIS_WEEK: 'THIS_WEEK',
  NEXT_FORTNIGHT: 'NEXT_FORTNIGHT',
  UPCOMING_MONTH: 'UPCOMING_MONTH',
} as const;
export type AdminOverviewRange = (typeof AdminOverviewRange)[keyof typeof AdminOverviewRange];

export interface AdminTaskOverview {
  range: AdminOverviewRange;
  from: string;
  to: string;
  members: { user: User; tasks: Task[] }[];
}

export interface DailyUpdate {
  id: string;
  userId: string;
  date: string;
  rawText: string;
  createdAt: string;
  updatedAt: string;
}

export interface MemberDayActivity {
  pickedUp: { sequenceNumber: number; title: string }[];
  statusChanges: {
    sequenceNumber: number;
    title: string;
    from: string | null;
    to: string | null;
  }[];
  completed: { sequenceNumber: number; title: string }[];
  blocked: { sequenceNumber: number; title: string; reason: string | null }[];
}

export interface TeamUpdateEntry {
  user: Pick<User, 'id' | 'name' | 'email' | 'role'>;
  text: string | null;
  activity: MemberDayActivity;
}

/** getMine: the member's manual update for a day + auto-captured activity. */
export interface MyDailyUpdate {
  update: DailyUpdate | null;
  activity: MemberDayActivity;
}

export interface StandupResult {
  /** Today — the day the standup is held. */
  standupDate: string;
  /** The previous working day the standup discusses. */
  activityDate: string;
  standup: string;
  members: TeamUpdateEntry[];
}

export const NotificationType = {
  TASK_ASSIGNED: 'TASK_ASSIGNED',
  STATUS_CHANGED: 'STATUS_CHANGED',
  BLOCKER_RAISED: 'BLOCKER_RAISED',
  BLOCKER_STALE: 'BLOCKER_STALE',
  TASK_OVERDUE: 'TASK_OVERDUE',
  COMMENT_ADDED: 'COMMENT_ADDED',
  MENTIONED: 'MENTIONED',
  NUDGE: 'NUDGE',
  DIGEST_READY: 'DIGEST_READY',
  ESCALATED: 'ESCALATED',
} as const;
export type NotificationType = (typeof NotificationType)[keyof typeof NotificationType];

export interface Notification {
  id: string;
  userId: string;
  type: NotificationType;
  message: string;
  relatedTaskId: string | null;
  relatedTask: { id: string; title: string } | null;
  isRead: boolean;
  createdAt: string;
}

export interface DailyBriefing {
  generatedAt: string;
  briefing: string;
  signals: {
    overdueCount: number;
    staleBlockersCount: number;
    dueTodayCount: number;
    staleTasksCount: number;
    needsReplyCount: number;
    atRiskJuniorsCount: number;
  };
}

/** GET /digest/today returns the same shape as GET /briefing — pre-generated, not on-demand. */
export type DailyDigest = DailyBriefing;

export interface WeeklyReview {
  generatedAt: string;
  review: string;
  signals: {
    completedCount: number;
    stillBlockedCount: number;
    overdueCount: number;
    memberCount: number;
  };
}

export interface OneOnOneSheet {
  generatedAt: string;
  user: {
    id: string;
    name: string;
    seniority: SeniorityLevel | null;
    developmentStage: DevelopmentStage | null;
  };
  sheet: string;
  signals: {
    completedCount: number;
    activeCount: number;
    blockedCount: number;
    overdueCount: number;
    stalledCount: number;
    dailyUpdateCount: number;
  };
}

export interface CycleTimeStats {
  summary: {
    medianCycleTimeDays: number | null;
    avgCycleTimeDays: number | null;
    medianLeadTimeDays: number | null;
    avgLeadTimeDays: number | null;
    sampleSize: number;
  };
  byMember: {
    user: { id: string; name: string };
    medianCycleTimeDays: number | null;
    avgCycleTimeDays: number | null;
    completedCount: number;
  }[];
  weeklyTrend: { weekStart: string; avgCycleTimeDays: number | null; completedCount: number }[];
  bugsBySeverity: {
    severity: BugSeverity;
    medianDays: number | null;
    avgDays: number | null;
    count: number;
  }[];
}

export interface SimilarBug {
  id: string;
  title: string;
  status: TaskStatus;
  severity: BugSeverity | null;
  updatedAt: string;
}

export interface SimilarBugsResult {
  candidates: SimilarBug[];
  note: string | null;
}

export interface AssigneeSuggestion {
  candidates: {
    user: { id: string; name: string; seniority: SeniorityLevel | null };
    workloadScore: number;
    activeCount: number;
    reason: string;
  }[];
  note: string | null;
}

export interface VelocityStats {
  weeklyTotals: { weekStart: string; completedCount: number }[];
  byMember: { user: { id: string; name: string }; weeklyTotals: { weekStart: string; completedCount: number }[] }[];
}

export const HealthStatus = {
  ON_TRACK: 'ON_TRACK',
  AT_RISK: 'AT_RISK',
  OFF_TRACK: 'OFF_TRACK',
} as const;
export type HealthStatus = (typeof HealthStatus)[keyof typeof HealthStatus];

export const VelocityTrend = {
  RISING: 'RISING',
  FLAT: 'FLAT',
  DECLINING: 'DECLINING',
  UNKNOWN: 'UNKNOWN',
} as const;
export type VelocityTrend = (typeof VelocityTrend)[keyof typeof VelocityTrend];

export interface ProjectHealth {
  score: number;
  status: HealthStatus;
  signals: {
    overduePct: number;
    blockedPct: number;
    stalePct: number;
    overdueNoActivityPct: number;
    velocityTrend: VelocityTrend;
    activeTaskCount: number;
  };
  verdict: string;
}

export interface NlQueryToolCall {
  name: string;
  args: Record<string, unknown>;
}

export interface NlQueryResult {
  answer: string;
  toolCalls: NlQueryToolCall[];
}

export type RebalanceSuggestion =
  | { balanced: true; message: string }
  | {
      balanced: false;
      fromUser: { id: string; name: string; workloadScore: number };
      toUser: { id: string; name: string; workloadScore: number };
      suggestedTask: { id: string; title: string; priority: Priority } | null;
      reason: string;
    };

export interface AiSettings {
  provider: string;
  model: string;
  baseUrl: string;
  apiKeyPreview: string | null;
  hasCustomKey: boolean;
  source: 'database' | 'env';
}

export interface AiSettingsUpdate {
  provider: string;
  model: string;
  baseUrl: string;
  /** Omit or leave empty to keep the currently-stored key unchanged. */
  apiKey?: string;
}

export interface AiConnectionTestResult {
  success: boolean;
  message: string;
  latencyMs?: number;
}

export interface ProjectHealthTrend {
  points: { date: string; score: number; status: HealthStatus }[];
  declining: boolean;
  delta: number;
}

export type DecisionQueueItem =
  | {
      type: 'REBALANCE';
      fromUser: { id: string; name: string; workloadScore: number };
      toUser: { id: string; name: string; workloadScore: number };
      suggestedTask: { id: string; title: string; priority: Priority } | null;
      reason: string;
    }
  | {
      type: 'PENDING_APPROVAL';
      taskId: string;
      title: string;
      priority: Priority;
      filedBy: string;
      filedAt: string;
    }
  | { type: 'STALE_BLOCKER'; taskId: string; title: string; assigneeName: string; blockedHours: number }
  | { type: 'DECLINING_PROJECT'; projectId: string; name: string; prevScore: number; currentScore: number }
  | { type: 'OVERDUE_STALE'; taskId: string; title: string; assigneeName: string; daysOverdue: number };
