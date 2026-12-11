@echo off
setlocal EnableExtensions
chcp 65001 >nul

rem GemLatch AI Studio Bridge - Windows double-click launcher.
rem Delegates interactive path input and validation to PowerShell so Unicode/Chinese
rem paths (e.g. E:\酒馆\GG) and non-NTFS drives work reliably without cmd.exe quirks.

set "BASE_DIR=%~dp0"

if not exist "%BASE_DIR%gemlatch.exe" (
    echo [ERROR] gemlatch.exe not found in %BASE_DIR%
    pause
    exit /b 1
)

if not exist "%BASE_DIR%allowlist.toml" (
    echo [ERROR] allowlist.toml not found in %BASE_DIR%
    pause
    exit /b 1
)

powershell -NoProfile -ExecutionPolicy Bypass -Command ^
  "$ErrorActionPreference = 'Stop';" ^
  "$base = $env:BASE_DIR.TrimEnd('\');" ^
  "$runtimeDir = Join-Path $base '.runtime';" ^
  "$lastFile = Join-Path $runtimeDir 'last-aistudio-workspace.txt';" ^
  "$lastWs = if (Test-Path -LiteralPath $lastFile) { (Get-Content -LiteralPath $lastFile -Raw -Encoding UTF8).Trim() } else { '' };" ^
  "Write-Host '========================================================';" ^
  "Write-Host '  GemLatch AI Studio Bridge (localhost:3006)';" ^
  "Write-Host '========================================================';" ^
  "Write-Host '';" ^
  "if ($lastWs) {" ^
  "  Write-Host '上次使用的项目目录:' $lastWs;" ^
  "  $inputPath = Read-Host '直接按回车复用，或粘贴/拖入新项目文件夹路径';" ^
  "  $ws = if ($inputPath.Trim()) { $inputPath } else { $lastWs };" ^
  "} else {" ^
  "  $ws = Read-Host '请粘贴或直接拖入目标项目文件夹路径后回车';" ^
  "};" ^
  "$ws = $ws.Trim().Trim([char]34).Trim([char]39);" ^
  "if ($ws.Length -gt 3) { $ws = $ws.TrimEnd('\') };" ^
  "if (-not $ws -or -not (Test-Path -LiteralPath $ws -PathType Container)) {" ^
  "  Write-Host ('[错误] 目录不存在: ' + $ws) -ForegroundColor Red;" ^
  "  exit 1;" ^
  "};" ^
  "New-Item -ItemType Directory -Force -Path $runtimeDir | Out-Null;" ^
  "Set-Content -LiteralPath $lastFile -Value $ws -Encoding UTF8;" ^
  "Write-Host '';" ^
  "Write-Host '正在启动本地网关: http://127.0.0.1:3006' -ForegroundColor Green;" ^
  "Write-Host ('工作区目录: ' + $ws);" ^
  "Write-Host '同目录下会自动生成 secret.key，用记事本打开复制 43 位密码贴到 AI Studio 右下角面板即可。';" ^
  "Write-Host '使用期间请保持此窗口不要关闭；按 Ctrl+C 可安全停止。';" ^
  "Write-Host '';" ^
  "& (Join-Path $base 'gemlatch.exe') --root $ws --port 3006"

set "RC=%ERRORLEVEL%"
echo.
if not "%RC%"=="0" (
    echo [退出] 退出码 %RC%，请查看上方信息。
)
pause
endlocal
