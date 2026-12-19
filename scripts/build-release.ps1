param(
  [string]$Version = '1.8.0',
  [string]$NodeExe = '',
  [string]$Cargo = '',
  [string]$Makensis = ''
)

$ErrorActionPreference = 'Stop'
$root = Split-Path -Parent $PSScriptRoot
if (-not (Test-Path -LiteralPath (Join-Path $root 'src\launcher.ts'))) {
  $root = (Get-Location).Path
}
$buildDir = Join-Path $root 'dist\build'
$releaseDir = Join-Path $root 'dist\release'
$payloadDir = Join-Path $buildDir 'payload'
$payloadApp = Join-Path $payloadDir 'app'
$payloadRuntime = Join-Path $payloadDir 'runtime'
$nsisScript = Join-Path $root 'installer\setup.nsi'
$releaseExe = Join-Path $releaseDir ("copilot-zh-setup-$Version.exe")

if (-not (Test-Path -LiteralPath $nsisScript)) { throw "找不到 NSIS 脚本：$nsisScript" }

function Find-Executable {
  param([string]$Explicit, [string[]]$Candidates, [string[]]$Commands)
  if ($Explicit -and (Test-Path -LiteralPath $Explicit)) { return $Explicit }
  foreach ($candidate in $Candidates) {
    if ($candidate -and (Test-Path -LiteralPath $candidate)) { return $candidate }
  }
  foreach ($command in $Commands) {
    $found = Get-Command $command -ErrorAction SilentlyContinue
    if ($found -and $found.Source -and (Test-Path -LiteralPath $found.Source)) { return $found.Source }
  }
  return $null
}

$makensisCandidates = @(
  $env:MAKENSIS,
  'C:\Program Files (x86)\NSIS\makensis.exe',
  'C:\Program Files\NSIS\makensis.exe'
)
if ($env:ChocolateyInstall) {
  $makensisCandidates += (Join-Path $env:ChocolateyInstall 'bin\makensis.exe')
}
$makensisPath = Find-Executable -Explicit $Makensis -Candidates $makensisCandidates -Commands @('makensis')
if (-not $makensisPath) {
  throw '找不到 makensis.exe；请安装 NSIS 3.x（例如 choco install nsis -y）或设置环境变量 MAKENSIS。'
}

$cargoCandidates = @((Join-Path $env:USERPROFILE '.cargo\bin\cargo.exe'))
if ($env:CARGO_HOME) {
  $cargoCandidates = @((Join-Path $env:CARGO_HOME 'bin\cargo.exe')) + $cargoCandidates
}
$cargoPath = Find-Executable -Explicit $Cargo -Candidates $cargoCandidates -Commands @('cargo')
if (-not $cargoPath) {
  throw '找不到 cargo；请先安装 Rust 工具链（CI 使用 windows-latest 预装的 MSVC 工具链）。'
}

Write-Host '清理 dist...'
if (Test-Path -LiteralPath $buildDir) { Remove-Item -LiteralPath $buildDir -Recurse -Force }
if (Test-Path -LiteralPath $releaseDir) { Remove-Item -LiteralPath $releaseDir -Recurse -Force }
New-Item -ItemType Directory -Force -Path $payloadApp, $payloadRuntime, $releaseDir | Out-Null

Write-Host '收集应用运行时与词典...'
Copy-Item -LiteralPath (Join-Path $root 'src') -Destination (Join-Path $payloadApp 'src') -Recurse -Force
Copy-Item -LiteralPath (Join-Path $root 'dict') -Destination (Join-Path $payloadApp 'dict') -Recurse -Force
foreach ($file in @('package.json', 'README.md', 'LICENSE', 'THIRD_PARTY_NOTICES.md')) {
  $sourceFile = Join-Path $root $file
  if (Test-Path -LiteralPath $sourceFile) {
    Copy-Item -LiteralPath $sourceFile -Destination (Join-Path $payloadApp $file) -Force
  }
}
Copy-Item -LiteralPath (Join-Path $root 'installer\config.json') -Destination (Join-Path $payloadDir 'config.json') -Force

Write-Host '编译 Rust 启动器（MSVC）...'
$launcherManifest = Join-Path $root 'launcher\Cargo.toml'
& $cargoPath build --release --manifest-path $launcherManifest
if ($LASTEXITCODE -ne 0) { throw "Rust 启动器编译失败：$LASTEXITCODE" }
$targetDir = if ($env:CARGO_TARGET_DIR) { Join-Path $env:CARGO_TARGET_DIR 'release' } else { Join-Path $root 'launcher\target\release' }
$launcherExe = Join-Path $targetDir 'launcher.exe'
if (-not (Test-Path -LiteralPath $launcherExe)) { throw "Rust 启动器未生成：$launcherExe" }
Copy-Item -LiteralPath $launcherExe -Destination (Join-Path $payloadDir 'launcher.exe') -Force

Write-Host '收集 Node 运行时...'
if ($NodeExe) {
  $nodePath = $NodeExe
} else {
  $nodePath = $null
  $resolved = & node -p "process.execPath" 2>$null
  if ($LASTEXITCODE -eq 0 -and $resolved) {
    $candidateNode = "$resolved".Trim()
    if (Test-Path -LiteralPath $candidateNode) { $nodePath = $candidateNode }
  }
  if (-not $nodePath) {
    $nodeCommand = Get-Command node -ErrorAction SilentlyContinue
    if ($nodeCommand) { $nodePath = $nodeCommand.Source }
  }
}
if (-not $nodePath -or -not (Test-Path -LiteralPath $nodePath)) { throw '找不到 node.exe' }
Copy-Item -LiteralPath $nodePath -Destination (Join-Path $payloadRuntime 'node.exe') -Force
$nodeDir = Split-Path -Parent $nodePath
$nodeLicense = Find-Executable -Explicit '' -Candidates @(
  (Join-Path $nodeDir 'LICENSE'),
  (Join-Path $nodeDir 'LICENSE.txt'),
  (Join-Path $nodeDir 'node.LICENSE.txt')
) -Commands @()
if ($nodeLicense) {
  Copy-Item -LiteralPath $nodeLicense -Destination (Join-Path $payloadRuntime 'node.LICENSE.txt') -Force
}

Write-Host '编译 NSIS 安装包...'
Push-Location (Join-Path $root 'installer')
try {
  & $makensisPath /V2 "/DVERSION=$Version" "/DPAYLOAD=$payloadDir" "/DOUTFILE=$releaseExe" 'setup.nsi'
  if ($LASTEXITCODE -ne 0) { throw "NSIS 编译失败：$LASTEXITCODE" }
} finally {
  Pop-Location
}
if (-not (Test-Path -LiteralPath $releaseExe)) { throw "安装包未生成：$releaseExe" }

$installerName = "copilot-zh-setup-$Version.exe"
$installerHash = (Get-FileHash -LiteralPath $releaseExe -Algorithm SHA256).Hash.ToLowerInvariant()
$checksumPath = Join-Path $releaseDir "$installerName.sha256"
[System.IO.File]::WriteAllText($checksumPath, "$installerHash  $installerName`n", [System.Text.Encoding]::ASCII)

Copy-Item -LiteralPath (Join-Path $root 'dict\zh-CN.json') -Destination (Join-Path $releaseDir 'zh-CN.json') -Force

Write-Host ''
Write-Host 'Release 产物：' -ForegroundColor Green
Get-ChildItem -LiteralPath $releaseDir -File | Select-Object Name, Length | Format-Table -AutoSize
