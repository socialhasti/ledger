$ErrorActionPreference = "Stop"
$proj = Split-Path -Parent $PSScriptRoot
$outDir = Join-Path $proj "release"
New-Item -ItemType Directory -Force -Path $outDir | Out-Null
$zipPath = Join-Path $outDir "stockout-ledger-v5-source.zip"
if (Test-Path $zipPath) { Remove-Item $zipPath -Force }

$staging = Join-Path $env:TEMP ("stockout_v5_pkg_" + [guid]::NewGuid().ToString("N"))
New-Item -ItemType Directory -Force -Path $staging | Out-Null

$includeItems = @(
  "public",
  "functions",
  "worker",
  "migrations",
  "tests",
  "baseline",
  "scripts",
  "package.json",
  "wrangler.toml",
  ".dev.vars.example",
  ".gitignore"
)

foreach ($item in $includeItems) {
  $src = Join-Path $proj $item
  if (Test-Path $src) {
    Copy-Item -Path $src -Destination $staging -Recurse -Force
  }
}

Get-ChildItem -Path $proj -Filter "*.md" | ForEach-Object {
  Copy-Item -Path $_.FullName -Destination $staging -Force
}

Compress-Archive -Path "$staging\*" -DestinationPath $zipPath -Force
Remove-Item $staging -Recurse -Force
Write-Output "Created clean source package: $zipPath"
