# GUNFORGE - publish helper
# Usage:  powershell -NoProfile -ExecutionPolicy Bypass -File tools\publish.ps1 -Message "v0.12: xxx"
# It stages everything under the repo root, commits, and pushes to origin.
param(
  [string]$Message = ""
)

$ErrorActionPreference = "Stop"
$root = Split-Path -Parent $PSScriptRoot
Set-Location $root

if (-not $Message) {
  $Message = "update " + (Get-Date -Format "yyyy-MM-dd HH:mm")
}

git add -A
$pending = git status --porcelain
if (-not $pending) {
  Write-Host "Nothing to commit. Working tree is clean."
  exit 0
}

git commit -m $Message
if ($LASTEXITCODE -ne 0) { throw "git commit failed" }

git push origin main
if ($LASTEXITCODE -ne 0) { throw "git push failed" }

Write-Host ""
Write-Host "Published: $Message"
git --no-pager log --oneline -1
