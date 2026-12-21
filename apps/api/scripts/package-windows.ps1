$ErrorActionPreference = 'Stop'

$apiDir = Split-Path -Parent $PSScriptRoot
$repoRoot = Resolve-Path (Join-Path $apiDir '..\..')
$releaseDir = Join-Path $apiDir 'release'
$packageDir = Join-Path $env:TEMP ('QuanLyKhiTai-Backend-' + [guid]::NewGuid().ToString('N'))
$archivePath = Join-Path $releaseDir 'QuanLyKhiTai-Backend-Windows.zip'

Set-Location $repoRoot

New-Item -ItemType Directory -Force -Path $releaseDir | Out-Null
if (Test-Path $packageDir) {
  Remove-Item -LiteralPath $packageDir -Recurse -Force
}
if (Test-Path $archivePath) {
  Remove-Item -LiteralPath $archivePath -Force
}

Write-Host 'Building API...'
& pnpm --filter api build
if ($LASTEXITCODE -ne 0) {
  throw 'API build failed.'
}

Write-Host 'Preparing production dependencies...'
try {
  & pnpm --filter api deploy --prod --node-linker hoisted $packageDir
  if ($LASTEXITCODE -ne 0) {
    throw 'Creating the production dependency bundle failed.'
  }

  Get-ChildItem -LiteralPath $packageDir -Force |
    Where-Object { $_.Name -notin @('node_modules', 'package.json') } |
    Remove-Item -Recurse -Force

  Copy-Item -Path (Join-Path $apiDir 'dist') -Destination $packageDir -Recurse -Force
  Copy-Item -Path (Join-Path $apiDir 'prisma') -Destination $packageDir -Recurse -Force
  Copy-Item -Path (Join-Path $apiDir 'deploy\windows\*') -Destination $packageDir -Recurse -Force

  Compress-Archive -Path (Join-Path $packageDir '*') -DestinationPath $archivePath -CompressionLevel Optimal
}
finally {
  if (Test-Path $packageDir) {
    Remove-Item -LiteralPath $packageDir -Recurse -Force
  }
}

Write-Host "Backend package created: $archivePath"
