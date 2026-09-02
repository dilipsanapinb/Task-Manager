<#
.SYNOPSIS
  night-batch.ps1 — Windows equivalent of night-batch.sh. Runs Kiro
  (headless CLI) unattended against each product repo's TeamPulse queue: no
  session left open, no approval clicks. Meant to be fired by Task
  Scheduler overnight — see Register-NightBatchTask.ps1, and ../README.md
  ("Part 3") for the concept.

  Prereqs per repo listed in repos.txt:
    - .kiro\settings\mcp.json registers the `teampulse` MCP server with
      TEAMPULSE_PROJECT_ID set to *that* repo's project (see mcp.example.json)
    - .kiro\steering\teampulse-orchestrator.md is present

.PARAMETER ReposFile
  Path to the repos list. Defaults to repos.txt next to this script.
  One absolute repo path per line; blank lines and lines starting with #
  are skipped. Copy repos.example.txt to repos.txt (gitignored) and edit —
  repos.txt holds local machine paths, not something to share.

.NOTES
  Requires Kiro CLI's Windows build (Windows 11 + PowerShell per Kiro's
  docs) and a Kiro Pro/Pro+/Pro Max/Power plan for headless mode. Windows
  CLI support is newer than macOS/Linux — expect to need more testing here.
#>

param(
  [string]$ReposFile = (Join-Path $PSScriptRoot 'repos.txt')
)

$ErrorActionPreference = 'Stop'

$LogDir = Join-Path $PSScriptRoot 'logs'
$Stamp = Get-Date -Format 'yyyyMMdd-HHmmss'
$MaxTasksPerRepo = if ($env:TEAMPULSE_NIGHT_BATCH_MAX_TASKS) { $env:TEAMPULSE_NIGHT_BATCH_MAX_TASKS } else { 20 }

$Prompt = @"
#teampulse-orchestrator
Work the TeamPulse orchestrator loop unattended, start to finish, with no
human present. Repeat: call list_assigned_tasks; if it returns any task,
fully process exactly one of them following the orchestrator steering
(implement, verify, then submit_for_review -- or update_task_status to
BLOCKED with a specific reason if you genuinely cannot proceed), then call
list_assigned_tasks again. Stop when it returns zero tasks, or after
$MaxTasksPerRepo tasks, whichever comes first.

No one is watching this session: never wait for approval and never ask a
clarifying question. If a task is ambiguous or you are unsure, mark it
BLOCKED with the specific question instead of guessing. When you stop,
print a one-line summary per task you touched: id, title, outcome
(REVIEW or BLOCKED + reason).
"@

if (-not (Get-Command kiro-cli -ErrorAction SilentlyContinue)) {
  Write-Error '[night-batch] kiro-cli not found on PATH. Install Kiro CLI and retry.'
  exit 1
}

if (-not $env:KIRO_API_KEY) {
  Write-Error '[night-batch] KIRO_API_KEY is not set. Headless mode requires it (Kiro Pro/Pro+/Pro Max/Power).'
  exit 1
}

if (-not (Test-Path $ReposFile -PathType Leaf)) {
  Write-Error "[night-batch] No repos file at $ReposFile. Copy repos.example.txt to repos.txt and list your product repos."
  exit 1
}

New-Item -ItemType Directory -Force -Path $LogDir | Out-Null
$overallStatus = 0
$processed = 0

foreach ($rawLine in Get-Content -Path $ReposFile) {
  $repo = $rawLine.Trim()
  if ($repo -eq '' -or $repo.StartsWith('#')) { continue }
  $repo = $repo.Replace('~', $HOME)

  if (-not (Test-Path $repo -PathType Container)) {
    Write-Warning "[night-batch] Skipping missing repo: $repo"
    $overallStatus = 1
    continue
  }

  $name = Split-Path $repo -Leaf
  $logFile = Join-Path $LogDir "$Stamp-$name.log"
  Write-Host "[night-batch] $(Get-Date -Format 'HH:mm:ss') Starting $repo -> $logFile"
  $processed++

  Push-Location $repo
  try {
    & kiro-cli chat --no-interactive --trust-all-tools `
      --require-mcp-startup --output-format stream-json $Prompt *> $logFile
    $status = $LASTEXITCODE
  } finally {
    Pop-Location
  }

  if ($status -ne 0) {
    Write-Warning "[night-batch] $repo exited with status $status -- see $logFile"
    $overallStatus = 1
  } else {
    Write-Host "[night-batch] $(Get-Date -Format 'HH:mm:ss') Finished $repo"
  }
}

if ($processed -eq 0) {
  Write-Warning "[night-batch] No repos in $ReposFile (only blanks/comments?)."
  $overallStatus = 1
}

exit $overallStatus
