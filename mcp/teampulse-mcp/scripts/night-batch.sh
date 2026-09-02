#!/usr/bin/env bash
set -euo pipefail

# night-batch.sh — run Kiro (headless CLI) unattended against each product
# repo's TeamPulse queue: no session left open, no approval clicks. Meant to
# be fired by launchd/cron overnight. See ../README.md ("Part 3") for setup.
#
# Prereqs per repo listed in repos.txt:
#   - .kiro/settings/mcp.json registers the `teampulse` MCP server with
#     TEAMPULSE_PROJECT_ID set to *that* repo's project (see mcp.example.json)
#   - .kiro/steering/teampulse-orchestrator.md is present
#
# Usage:
#   ./night-batch.sh [repos-file]   # defaults to repos.txt next to this script
#
# repos-file: one absolute repo path per line. Blank lines and lines
# starting with # are skipped. Copy repos.example.txt to repos.txt (gitignored)
# and edit it — repos.txt holds local machine paths, not something to share.

SCRIPT_DIR="$(cd "$(dirname "${BASH_SOURCE[0]}")" && pwd)"
REPOS_FILE="${1:-$SCRIPT_DIR/repos.txt}"
LOG_DIR="$SCRIPT_DIR/logs"
STAMP="$(date +%Y%m%d-%H%M%S)"
MAX_TASKS_PER_REPO="${TEAMPULSE_NIGHT_BATCH_MAX_TASKS:-20}"

PROMPT="#teampulse-orchestrator
Work the TeamPulse orchestrator loop unattended, start to finish, with no
human present. Repeat: call list_assigned_tasks; if it returns any task,
fully process exactly one of them following the orchestrator steering
(implement, verify, then submit_for_review — or update_task_status to
BLOCKED with a specific reason if you genuinely cannot proceed), then call
list_assigned_tasks again. Stop when it returns zero tasks, or after
${MAX_TASKS_PER_REPO} tasks, whichever comes first.

No one is watching this session: never wait for approval and never ask a
clarifying question. If a task is ambiguous or you are unsure, mark it
BLOCKED with the specific question instead of guessing. When you stop,
print a one-line summary per task you touched: id, title, outcome
(REVIEW or BLOCKED + reason)."

if ! command -v kiro-cli >/dev/null 2>&1; then
  echo "[night-batch] kiro-cli not found on PATH. Install Kiro CLI and retry." >&2
  exit 1
fi

if [ -z "${KIRO_API_KEY:-}" ]; then
  echo "[night-batch] KIRO_API_KEY is not set. Headless mode requires it (Kiro Pro/Pro+/Pro Max/Power)." >&2
  exit 1
fi

if [ ! -f "$REPOS_FILE" ]; then
  echo "[night-batch] No repos file at $REPOS_FILE. Copy repos.example.txt to repos.txt and list your product repos." >&2
  exit 1
fi

mkdir -p "$LOG_DIR"
overall_status=0
processed=0

while IFS= read -r repo || [ -n "$repo" ]; do
  repo="${repo%%$'\r'}"
  repo="${repo#"${repo%%[![:space:]]*}"}"
  case "$repo" in
    ''|'#'*) continue ;;
  esac
  repo="${repo/#\~/$HOME}"

  if [ ! -d "$repo" ]; then
    echo "[night-batch] Skipping missing repo: $repo" >&2
    overall_status=1
    continue
  fi

  name="$(basename "$repo")"
  log_file="$LOG_DIR/${STAMP}-${name}.log"
  echo "[night-batch] $(date '+%H:%M:%S') Starting $repo -> $log_file"
  processed=$((processed + 1))

  set +e
  ( cd "$repo" && kiro-cli chat --no-interactive --trust-all-tools \
      --require-mcp-startup --output-format stream-json "$PROMPT" \
  ) >"$log_file" 2>&1
  status=$?
  set -e

  if [ $status -ne 0 ]; then
    echo "[night-batch] $repo exited with status $status — see $log_file" >&2
    overall_status=1
  else
    echo "[night-batch] $(date '+%H:%M:%S') Finished $repo"
  fi
done < "$REPOS_FILE"

if [ "$processed" -eq 0 ]; then
  echo "[night-batch] No repos in $REPOS_FILE (only blanks/comments?)." >&2
  overall_status=1
fi

exit $overall_status
