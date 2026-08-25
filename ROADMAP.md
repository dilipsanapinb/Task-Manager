# TeamPulse — Build Roadmap

Source: `TeamPulse_AI_PRD.docx`. Local-first team & task management platform with AI-assisted
natural-language task creation.

## Stack decisions

- **Frontend:** Next.js (App Router) + TypeScript + Tailwind CSS
- **Backend:** Node.js + NestJS + TypeScript + Prisma ORM
- **Database:** PostgreSQL, run via `docker-compose.yml` (postgres + pgAdmin on :5050)
- **AI provider:** DeepSeek (OpenAI-compatible API), config-driven so other providers
  (local Qwen, other OpenAI-compatible endpoints) can be swapped in later per PRD §7
- **Auth:** JWT-based, roles = `ADMIN`, `TEAM_LEAD`, `MEMBER`

## Current build pass: Phase 1 (Foundation) + core AI task creation

Everything below is in scope for this pass. Everything under "Deferred" is explicitly out of
scope until this pass ships and is reviewed.

### Backend modules (NestJS, one module per PRD entity group)

| Module | Responsibility |
|---|---|
| `auth` | register/login, JWT issue/verify, password hashing, role guard |
| `users` | user CRUD, profile, active/inactive, manager/team assignment |
| `teams` | team CRUD, add/remove members, assign team lead |
| `projects` | project CRUD, owner/members/status/dates/priority/progress, `GET /projects/:id/health` (deterministic 0-100 score + AI one-line verdict) |
| `tasks` | task CRUD (with `startDate`), assign/prioritize/schedule, comments (with `@Name` mention parsing → `MENTIONED` notification), tags, activity log, status transitions, `blockedAt` SLA timestamp; delete restricted to the task's creator or an ADMIN — an assignee who isn't the creator can still edit/update but not delete |
| `dashboard` | aggregate read endpoints: personal (today/upcoming/overdue), admin team overview, admin task-overview-by-range (Today/Tomorrow/This week/Next fortnight/Upcoming month, per user) |
| `ai` | DeepSeek client, `/ai/extract-task` (NL → structured JSON per PRD §6), `/ai/extract-tasks-bulk` (long-document → multiple task proposals, pulled forward from Phase 3's "Meeting Notes → Tasks"), dedup search against existing tasks, `/ai/tasks/confirm` (validated create/update), a provider-agnostic `complete()` for narrative (non-JSON) generation, `ai_interactions`/`ai_suggestions` logging |
| `daily-updates` | end-of-day free-text updates (upsert per user per day), AI-generated team standup synthesized from updates + current task state (pulled forward from Phase 2/5) |
| `notifications` | in-app notifications: event-driven (assigned, reassigned, status change, blocker raised, comment) fired synchronously from `TasksService`, plus a `@Cron(EVERY_30_MINUTES)` sweep for stale-blocker (>48h) and newly-overdue tasks (pulled forward from Phase 2/Tier-1 #2-3) |
| `briefing` | `GET /briefing` (admin/lead) — read-only signals (overdue, blockers open 24h+, due today, tasks stalled 5+ days, comments awaiting reply) + one DeepSeek prompt → a ≤10-line prioritized morning briefing (pulled forward from Phase 5 "Work Radar" / Tier-1 #4) |
| `analytics` | `GET /analytics/cycle-time` (created→DONE + first-IN_PROGRESS→DONE "lead time", median/avg, by-member, 8-week trend), `GET /analytics/velocity` (completed-tasks/week, team + by-member) — both derived from `TaskActivity`, no new state (Tier 1 #5) |
| `nl-query` | `POST /nl-query` (admin/lead) — real OpenAI-style tool-calling loop (`AiProviderService.chatWithTools`, capped at 5 round-trips) over 8 read-only tools (workload, blocked, overdue, velocity, cycle-time, completed-in-range, list-projects, project-health-by-fuzzy-name) so a lead can ask an open-ended question and get an answer grounded only in real query results (Tier 1 #10, "ask your data") |
| `rebalance` | `GET /rebalance/suggestion` (admin/lead) — compares workload scores, and if the gap exceeds a threshold, has DeepSeek pick ONE real task (id validated server-side) to move from the most- to least-loaded member; confirm reuses the existing `PATCH /tasks/:id` reassignment, no new write endpoint (Tier 2 #8) |

### Frontend routes (Next.js App Router)

| Route group | Contents |
|---|---|
| `(auth)/login` | login form |
| `(dashboard)/dashboard` | personal dashboard: today, upcoming, overdue, progress |
| `(dashboard)/tasks` | task list/board, create/edit, comments, tags, AI quick-add bar; admin/lead: task-overview-by-range filter (Today/Tomorrow/This week/Next fortnight/Upcoming month) inline with the other filters |
| `(dashboard)/meeting-notes` | paste large markdown notes → AI proposes one task per action item → bulk review/edit/confirm |
| `(dashboard)/daily-updates` | write today's end-of-day update (markdown); admin/lead: AI team standup + raw per-member updates |
| `(dashboard)/projects` | project list/detail; admin/lead: on-demand "Check health" panel per project |
| `(dashboard)/teams` | team management (admin/lead only) |
| `(dashboard)/admin` | AI daily briefing, admin team overview (workload, active/blocked/overdue, deactivate user), workload rebalancing suggestion, throughput (velocity + cycle-time charts) |
| `(dashboard)/ask` | open-ended chat-style Q&A over the team's real data (admin/lead only) |

### AI task creation flow (PRD §6, §15)

1. User types a natural-language instruction (e.g. "Mayur, investigate why deployment is
   failing") into the AI quick-add bar.
2. Frontend calls `POST /ai/extract-task` → DeepSeek returns structured JSON
   (`intent`, `assignee`, `title`, `priority`, `due_date`, `confidence`).
3. Backend validation layer checks: assignee exists, project exists (if referenced), date is
   valid, and searches existing tasks for likely duplicates — **never writes to the DB directly
   from the LLM output**.
4. Frontend shows a review card with the extracted fields (editable) and duplicate-match
   warning, if any.
5. User confirms → `POST /ai/tasks/confirm` creates or updates the task through the normal
   `tasks` service, and logs an `ai_interactions` row (model, confidence, source = AI).

### Meeting notes → tasks (pulled forward from Phase 3)

For bulk input (daily standup notes, meeting minutes): a markdown textarea (`(dashboard)/meeting-notes`,
edit/preview toggle using a safe `marked` + DOMPurify renderer ported from SBOne's
`packages/shared/src/markdown`) → `POST /ai/extract-tasks-bulk` scans the whole document and
returns one task proposal per distinct action item (same shape as single extraction, non-actionable
discussion is ignored) → each proposal is independently editable/selectable → bulk confirm loops
`POST /ai/tasks/confirm` per selected task. One `ai_interactions` row is logged for the whole
document (average confidence across items); unlike single extraction it isn't linked back to a
single `resultTaskId` since a batch can produce many tasks.

### Daily updates + AI standup (pulled forward from Phase 2/5)

Each member can write one free-form end-of-day update per day (`(dashboard)/daily-updates`,
upsert by `[userId, date]`). For a lead/admin, "Generate standup" (`GET /daily-updates/standup`)
synthesizes yesterday's/today's updates + a live task snapshot (overdue, blocked with reasons,
due-on-date, completed-on-date) across their visible team into a markdown summary — three
sections: What shipped / What's blocked / At risk today. The prompt is explicitly told to only
state facts present in the input (no invented outcomes); the standup itself is generated fresh
on each request rather than persisted, keeping the model simple. `DailyUpdateTask` (per-item
task-linking / auto status-update suggestions) stays deferred — the raw-text + task-snapshot
approach is enough for a useful standup without it.

### Blockers SLA + Notifications (Tier 1 #2/#3, "push not pull")

`Task.blockedAt` is stamped when status transitions to `BLOCKED` and cleared when it transitions
away — the base for surfacing how long a blocker has actually been open, not just that it exists.
`Notification` (type, message, `relatedTaskId`, `isRead`) is fired two ways:
- **Event-driven**, synchronously from `TasksService` — task assigned/reassigned (not to the
  actor), status changed on a task you don't own, a task you're on gets marked `BLOCKED` (notifies
  both assignee and creator), a comment lands on your task.
- **Time-based**, from `NotificationsCronService` (`@nestjs/schedule`, every 30 min) — a blocker
  open >48h, or a task that just crossed its due date. Dedup is "does a notification of this type
  already exist for this task created at/after the episode start (`blockedAt` / `dueDate`)?", so
  it correctly re-fires if the task is blocked again later or the due date moves, with no separate
  tracking table.

Frontend: a bell in the sidebar header (unread badge, polls every 60s) with a dropdown list;
clicking a notification marks it read and deep-links to `/tasks?taskId=…`, which opens that task's
detail modal directly. Webhook/Slack/email delivery stays deferred — in-app first, per Hermes's
ranking.

### AI Daily Briefing (Tier 1 #4, pulled forward from Phase 5 "Work Radar")

Distinct from the standup: no member input required, purely computed from task state, always
available. `BriefingService` gathers five deterministic signals over the manager's visible team —
overdue, blockers open 24h+ (a more sensitive threshold than the 48h notification escalation),
due today, tasks untouched 5+ days (possibly stalled), and tasks whose latest comment isn't from
the assignee and is 24h+ old (likely awaiting a reply) — then one DeepSeek prompt turns them into
a ≤10-line briefing ordered by urgency, ending with a "**Top priority:**" line. The signal counts
are shown as deterministic chips above the AI narrative — the count is code, the explanation is
AI, never the other way round. Manually triggered ("Generate today's briefing" on `/admin`), same
as the standup — no scheduling/delivery channel exists yet to push it automatically.

### Cycle time, velocity & project health (Tier 1 #5/#6, "stop guessing about output")

`AnalyticsService` derives "when did this become DONE" once from `TaskActivity` (latest
`field:'status', newValue:'DONE'` row per task) and reuses it for both endpoints: **cycle time**
(created→DONE, Hermes's explicit definition) and **lead time** (first IN_PROGRESS→DONE — the
"active work" span; note this inverts some teams' Kanban jargon but matches what was actually
asked for). Velocity buckets completions into the last 8 Monday-start weeks, team-wide and per
member. **Project health** (`ProjectsService.getHealth`) follows the same deterministic-score/
AI-explanation split as the daily briefing: `score = 100 - overduePct*40 - blockedPct*30 -
stalePct*20 - (10 if velocity declining)`, mapped to ON_TRACK/AT_RISK/OFF_TRACK — the AI only
writes the one-line "because X, Y, Z" on top of numbers it's explicitly told not to contradict.
On-demand per project (button in the project detail modal), not computed in bulk for the list.

### Today filter fix

"Today" (personal dashboard, `/tasks?view=today`, and the admin task-overview TODAY range) now
means due today **OR** currently `IN_PROGRESS`, not just due today — a task with no due date that
someone is actively working on still belongs in today's view. The other admin-overview ranges
(Tomorrow, This week, …) stay purely due-date based by design.

### Deactivate user

"Delete" a user is a soft-delete (`isActive = false`, not a hard `DELETE`) — `Task.creatorId`/
`assigneeId` are required foreign keys, so a true hard delete would either fail on the constraint
or force a destructive cascade through their real task/comment history. Deactivating blocks login
immediately (`AuthService`/`JwtStrategy` both already gate on `isActive`) and drops them from every
manager-facing view via `findVisibleForManager`, while preserving everything they created or are
assigned to. Admin-only, self-deactivation blocked. No reactivation UI yet — once deactivated a
user disappears from the admin table entirely (only fixable via direct DB access today).

### Ask your data (Tier 1 #10, "the creative crown jewel")

The first agentic (not single-shot) AI feature in the app: `AiProviderService.chatWithTools`
implements a real OpenAI-style tool-calling loop — the model can call any of 8 read-only tools
(`get_workload_summary`, `get_blocked_tasks`, `get_overdue_tasks`, `get_velocity`,
`get_cycle_time_stats`, `get_completed_tasks`, `list_projects`, `get_project_health`), see the
result, and either call another tool or answer, capped at 5 round-trips as a runaway backstop.
`get_project_health` takes a fuzzy project name and resolves it server-side (exact match first,
substring match second); on zero or multiple matches it returns the real project list so the
model can ask the user to disambiguate rather than guessing. Every tool is read-only — this is
"ask your data," not "take an action" (that's the separate, deferred AI Team Assistant). Verified
live chaining `list_projects` → `get_project_health` for both a nonexistent name (graceful
"did you mean" response) and a real one (accurate score/status/verdict). Frontend is a simple
session-local chat log (`/ask`, admin/lead only) with an expandable "What I checked" per answer
for transparency — no conversation memory is replayed to the model between turns, each question
is independent.

### @mentions (Tier 2 #11, "trivial to add")

No mention-picker UI — a plain-text convention. `TasksService.addComment` regex-matches `@word`
tokens out of the comment, resolves each against the user roster (exact full-name match, else
first-name match, both case-insensitive), and fires a new `MENTIONED` notification per resolved
user — skipping the comment author and whoever already got `COMMENT_ADDED` as the task's assignee,
so a mentioned assignee isn't double-notified for the same comment. Frontend highlights `@word`
tokens in rendered comments (`MentionText`, plain regex split, no markdown involved). Verified
live: mentioning the task's own assignee correctly deduped against their existing
`COMMENT_ADDED` notification; mentioning a different team member correctly fired `MENTIONED`.

### Workload rebalancing (Tier 2 #8, AI suggestion / human confirm)

Same pattern as every other AI feature here: the model proposes, a human confirms, nothing is
auto-written. `RebalanceService` reuses `DashboardService.getAdminDashboard`'s workload scores —
if the gap between the most- and least-loaded member (with active work) is below a threshold, it
returns `{ balanced: true }` without calling the AI at all. Otherwise it hands DeepSeek the
overloaded member's real active tasks (with real ids) via the new `AiProviderService.completeJson`
generic structured-completion helper, asking it to pick ONE task id to move and explain why —
the response is matched back against the real candidate list (falls back to the first candidate
if the model somehow returns an unrecognized id, rather than trusting an invented one). Confirming
reuses the existing `PATCH /tasks/:id` reassignment — no new write endpoint. Verified live: with
workload artificially skewed via three CRITICAL tasks, the model correctly avoided all three and
picked the one lower-priority, not-yet-started task instead, matching the prompt's stated
preference for the least disruptive move.

### Task delete permission + start date

Previously any authenticated user could delete any task, regardless of who created or was
assigned it. Now `TasksService.remove` only allows the task's **creator** or an **ADMIN** —
notably, an assignee who didn't create the task (e.g. a member assigned work by an admin) can
still fully edit/update it via `update()`, just not remove it outright. The frontend hides the
delete button (replaced with an explanatory note) for anyone who doesn't satisfy that rule,
backed by the same server-side check. Also added `Task.startDate` (parallel to `dueDate` in
every place it's handled: create/update DTOs, activity-log diffing, the task create/edit forms
with a start-must-be-on-or-before-due validation). Verified live end-to-end with fresh
throwaway accounts: assignee-not-creator correctly got 403 on delete but 200 on a status edit;
the admin creator correctly got 200 on delete; `startDate` round-tripped correctly through create.

### Database entities in this pass

`User`, `Team`, `TeamMember`, `Project`, `ProjectMember`, `Task`, `TaskComment`, `TaskActivity`,
`TaskTag`, `AiInteraction`, `AiSuggestion`, `DailyUpdate`, `Notification`.

`task_dependencies`, `daily_update_tasks`, `meetings`, `meeting_notes`, `work_logs` are PRD
entities for later phases — added to the schema when their phase is actually built, not modeled
speculatively now.

## Deferred (not this pass)

- Phase 2: admin activity feed, webhook/Slack/email notification delivery (in-app notifications +
  blockers SLA were pulled forward, see above)
- Phase 3 (remaining AI): assignee/deadline auto-detection beyond extraction, daily/weekly AI
  summaries (meeting notes → tasks was pulled forward, see above)
- Phase 4: AI Team Assistant / Personal AI Assistant chat, dependency analysis (project health
  and workload rebalancing were both pulled forward, see above)
- Phase 5: Work Radar visualization, org knowledge/RAG, local Qwen provider, scheduled/pushed
  delivery of the briefing (AI daily briefing and the NL query interface were both pulled
  forward, see above)
- Tier 2 (Hermes): effort estimates vs. actuals, task dependencies + critical path, recurring
  tasks/templates, weekly status report export (@mentions and workload rebalancing were pulled
  forward, see above)

## Environment setup (after scaffold)

1. `docker compose up -d` — starts Postgres (`localhost:5432`) and pgAdmin (`http://localhost:5050`,
   login `admin@example.com` / `admin`)
2. `backend/.env` — copy from `.env.example`, set `DATABASE_URL` and `DEEPSEEK_API_KEY`
3. `cd backend && npx prisma migrate dev` — creates schema in Postgres
4. `npm run dev` (root) — runs backend (`:5001`) + frontend (`:5173`) concurrently

Ports: frontend `http://localhost:5173`, backend API `http://localhost:5001/api` (avoids the
common `3000`/`4000` conflicts on a shared dev machine; `5000` was skipped since macOS's Control
Center/AirPlay Receiver binds it by default).

Seed login (first admin account, created via `/auth/register` then promoted to `ADMIN` directly
in Postgres — there's no bootstrap admin flow yet, promote any account the same way):
`admin@teampulse.local` / `changeme123`. Change the password after first login.
