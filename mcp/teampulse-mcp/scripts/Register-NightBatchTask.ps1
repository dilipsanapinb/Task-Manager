<#
.SYNOPSIS
  One-time setup: registers night-batch.ps1 as a Windows Scheduled Task
  that fires nightly at 23:00. Run this once, interactively, as the user
  who should own the task (not as SYSTEM — it needs your Kiro session
  context and file access).

.EXAMPLE
  # Test manually first:
  .\night-batch.ps1
  # Then register the nightly run:
  .\Register-NightBatchTask.ps1

.NOTES
  KIRO_API_KEY must be visible to the scheduled task. This script reads it
  from your current user environment variable (Environment.SetEnvironmentVariable
  with 'User' scope) — set it once with:
    [Environment]::SetEnvironmentVariable('KIRO_API_KEY', 'your-key', 'User')
  before running this script, so the task can pick it up.
#>

$ErrorActionPreference = 'Stop'

$TaskName = 'TeamPulse Night Batch'
$ScriptPath = Join-Path $PSScriptRoot 'night-batch.ps1'

if (-not [Environment]::GetEnvironmentVariable('KIRO_API_KEY', 'User')) {
  Write-Warning "KIRO_API_KEY is not set for your user account. Set it first:`n  [Environment]::SetEnvironmentVariable('KIRO_API_KEY', 'your-key', 'User')"
}

$Action = New-ScheduledTaskAction -Execute 'powershell.exe' `
  -Argument "-NoProfile -ExecutionPolicy Bypass -File `"$ScriptPath`""

$Trigger = New-ScheduledTaskTrigger -Daily -At 23:00

$Settings = New-ScheduledTaskSettingsSet `
  -StartWhenAvailable `
  -DontStopOnIdleEnd `
  -ExecutionTimeLimit (New-TimeSpan -Hours 10)

Register-ScheduledTask -TaskName $TaskName -Action $Action -Trigger $Trigger `
  -Settings $Settings -Description 'Runs the TeamPulse Kiro orchestrator unattended overnight.' `
  -Force

Write-Host "Registered scheduled task '$TaskName' — fires nightly at 23:00."
Write-Host "Test it immediately with: Start-ScheduledTask -TaskName '$TaskName'"
Write-Host "Remove it with: Unregister-ScheduledTask -TaskName '$TaskName' -Confirm:`$false"
