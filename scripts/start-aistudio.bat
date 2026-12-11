@echo off
setlocal EnableExtensions
chcp 65001 >nul

rem GemLatch AI Studio Bridge - Windows double-click launcher.
rem Delegates interactive path input, port check/kill, and validation to PowerShell
rem so Unicode/Chinese paths (e.g. E:\酒馆\GG) work reliably without cmd.exe quirks.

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
  "$port = 3006;" ^
  "$lan = $false;" ^
  "function Get-LanIps {" ^
  "  $ips = @();" ^
  "  try { $ips += @(Get-NetIPAddress -AddressFamily IPv4 -ErrorAction Stop | Where-Object { $_.IPAddress -match '^(10\.|172\.(1[6-9]|2[0-9]|3[0-1])\.|192\.168\.)' -and $_.PrefixOrigin -ne 'WellKnown' } | Select-Object -ExpandProperty IPAddress) }" ^
  "  catch { foreach ($m in (ipconfig 2>$null | Select-String '(\d{1,3}\.\d{1,3}\.\d{1,3}\.\d{1,3})')) { $ip = $m.Matches[0].Groups[1].Value; if ($ip -match '^(10\.|172\.(1[6-9]|2[0-9]|3[0-1])\.|192\.168\.)') { $ips += $ip } } };" ^
  "  return @($ips | Sort-Object -Unique)" ^
  "};" ^
  "function Get-PortPids([int]$p) {" ^
  "  $ids = @();" ^
  "  try { $ids += @(Get-NetTCPConnection -LocalPort $p -State Listen -ErrorAction Stop | Select-Object -ExpandProperty OwningProcess) }" ^
  "  catch { foreach ($m in (netstat -ano -p TCP 2>$null | Select-String (':' + $p + '\s+.*LISTENING\s+(\d+)\s*$'))) { $ids += [int]$m.Matches[0].Groups[1].Value } };" ^
  "  return @($ids | Where-Object { $_ -gt 0 -and $_ -ne $PID } | Sort-Object -Unique)" ^
  "};" ^
  "function Format-PortPids($ids) {" ^
  "  $parts = foreach ($id in $ids) { $pr = Get-Process -Id $id -ErrorAction SilentlyContinue; if ($pr) { 'PID ' + $id + ' (' + $pr.ProcessName + ')' } else { 'PID ' + $id } };" ^
  "  return ($parts -join ', ')" ^
  "};" ^
  "function Stop-Port([int]$p) {" ^
  "  $ids = Get-PortPids $p;" ^
  "  if (-not $ids -or $ids.Count -eq 0) { Write-Host ('[端口] 端口 ' + $p + ' 当前空闲，无需清理。') -ForegroundColor Green; return $true };" ^
  "  Write-Host ('[端口] 正在结束占用端口 ' + $p + ' 的进程: ' + (Format-PortPids $ids)) -ForegroundColor Yellow;" ^
  "  foreach ($id in $ids) { try { Stop-Process -Id $id -Force -ErrorAction Stop } catch { Write-Host ('[警告] 结束 PID ' + $id + ' 失败: ' + $_.Exception.Message) -ForegroundColor Red } };" ^
  "  Start-Sleep -Milliseconds 350;" ^
  "  $left = Get-PortPids $p;" ^
  "  if ($left -and $left.Count -gt 0) { Write-Host ('[错误] 仍有进程占用端口 ' + $p + '（可能需要管理员权限）: ' + (Format-PortPids $left)) -ForegroundColor Red; return $false };" ^
  "  Write-Host ('[端口] 端口 ' + $p + ' 已释放。') -ForegroundColor Green; return $true" ^
  "};" ^
  "while ($true) {" ^
  "  $lastWs = if (Test-Path -LiteralPath $lastFile) { (Get-Content -LiteralPath $lastFile -Raw -Encoding UTF8).Trim() } else { '' };" ^
  "  $busy = Get-PortPids $port;" ^
  "  Write-Host '';" ^
  "  Write-Host '========================================================';" ^
  "  Write-Host ('  GemLatch AI Studio Bridge (http://127.0.0.1:' + $port + ')');" ^
  "  Write-Host '========================================================';" ^
  "  if ($busy -and $busy.Count -gt 0) { Write-Host ('[状态] 端口 ' + $port + ' 已被占用: ' + (Format-PortPids $busy)) -ForegroundColor Yellow }" ^
  "  else { Write-Host ('[状态] 端口 ' + $port + ' 空闲可用') -ForegroundColor Green };" ^
  "  if ($lan) {" ^
  "    $lanIps = Get-LanIps;" ^
  "    $lanHint = if ($lanIps.Count -gt 0) { ($lanIps | ForEach-Object { 'http://' + $_ + ':' + $port }) -join ' | ' } else { '未检测到局域网 IPv4，请用 ipconfig 查看' };" ^
  "    Write-Host ('[网络] 局域网手机模式已开启 (--allow-lan) -> ' + $lanHint) -ForegroundColor Cyan" ^
  "  } else {" ^
  "    Write-Host '[网络] 仅本机 127.0.0.1（输入 l 可开启局域网手机连接）' -ForegroundColor Gray" ^
  "  };" ^
  "  Write-Host '快捷命令: l 开关局域网(手机连接) | k [端口] 杀端口 | p [端口] 改端口 | q 退出';" ^
  "  Write-Host '';" ^
  "  if ($lastWs) {" ^
  "    Write-Host ('上次使用的项目目录: ' + $lastWs);" ^
  "    $raw = Read-Host '直接回车复用，粘贴/拖入新目录，或输入 l / k';" ^
  "  } else {" ^
  "    $raw = Read-Host '请粘贴/拖入目标项目目录后回车，或输入 l / k';" ^
  "  };" ^
  "  $cmd = $raw.Trim();" ^
  "  if ($cmd -match '^(?i)(q|quit|exit)$') { exit 0 };" ^
  "  if ($cmd -match '^(?i)(l|lan)$') { $lan = -not $lan; if ($lan) { Write-Host '[网络] 已开启局域网手机模式（仅放行局域网私网 IP，仍强校验 secret.key）' -ForegroundColor Cyan } else { Write-Host '[网络] 已切回仅本机 127.0.0.1 模式' -ForegroundColor Green }; continue };" ^
  "  if ($cmd -match '^(?i)(k|kill)(?:\s+(\d+))?$') { $tp = if ($Matches[2]) { [int]$Matches[2] } else { $port }; Stop-Port $tp | Out-Null; continue };" ^
  "  if ($cmd -match '^(?i)(p|port)\s+(\d+)$') { $np = [int]$Matches[2]; if ($np -ge 1024 -and $np -le 65535) { $port = $np; Write-Host ('[端口] 已切换端口为 ' + $port) -ForegroundColor Cyan } else { Write-Host '[错误] 端口需在 1024-65535 之间' -ForegroundColor Red }; continue };" ^
  "  $ws = if ($cmd) { $cmd } else { $lastWs };" ^
  "  $ws = $ws.Trim().Trim([char]34).Trim([char]39);" ^
  "  if ($ws.Length -gt 3) { $ws = $ws.TrimEnd('\') };" ^
  "  if (-not $ws -or -not (Test-Path -LiteralPath $ws -PathType Container)) { Write-Host ('[错误] 目录不存在: ' + $ws) -ForegroundColor Red; continue };" ^
  "  $busyNow = Get-PortPids $port;" ^
  "  if ($busyNow -and $busyNow.Count -gt 0) {" ^
  "    Write-Host ('[冲突] 端口 ' + $port + ' 已被占用: ' + (Format-PortPids $busyNow)) -ForegroundColor Yellow;" ^
  "    $nextPort = $port + 2;" ^
  "    while ($nextPort -le 65535) { $nextPids = Get-PortPids $nextPort; if (-not $nextPids -or $nextPids.Count -eq 0) { break }; $nextPort++ };" ^
  "    if ($nextPort -gt 65535) { Write-Host '[错误] 没有可用的备用端口（已搜索至 65535）' -ForegroundColor Red; continue };" ^
  "    $oldPort = $port; $port = $nextPort;" ^
  "    Write-Host ('[提示] 端口 ' + $oldPort + ' 被占用，已自动切换到 ' + $port + '，请在 AI Studio 面板中使用 http://127.0.0.1:' + $port) -ForegroundColor Cyan;" ^
  "    if ($lan) { $lanIps = Get-LanIps; if ($lanIps.Count -gt 0) { Write-Host ('[手机连接地址] ' + (($lanIps | ForEach-Object { 'http://' + $_ + ':' + $port }) -join '  或  ')) -ForegroundColor Cyan } };" ^
  "  };" ^
  "  New-Item -ItemType Directory -Force -Path $runtimeDir | Out-Null;" ^
  "  Set-Content -LiteralPath $lastFile -Value $ws -Encoding UTF8;" ^
  "  $exeArgs = @('--root', $ws, '--port', [string]$port);" ^
  "  if ($lan) { $exeArgs += '--allow-lan' };" ^
  "  Write-Host '';" ^
  "  Write-Host ('正在启动网关: http://127.0.0.1:' + $port) -ForegroundColor Green;" ^
  "  if ($lan) {" ^
  "    $lanIps = Get-LanIps;" ^
  "    if ($lanIps.Count -gt 0) { Write-Host ('手机同 Wi-Fi 连接地址: ' + (($lanIps | ForEach-Object { 'http://' + $_ + ':' + $port }) -join '  或  ')) -ForegroundColor Cyan };" ^
  "    Write-Host '首次开启局域网模式若弹出 Windows 防火墙，请勾选「专用网络」并允许访问。' -ForegroundColor Yellow" ^
  "  };" ^
  "  Write-Host ('工作区目录: ' + $ws);" ^
  "  Write-Host '同目录下会自动生成 secret.key，用记事本打开复制 43 位密码贴到 AI Studio 面板即可。';" ^
  "  Write-Host '使用期间请保持此窗口不要关闭；按 Ctrl+C 可安全停止。';" ^
  "  Write-Host '';" ^
  "  & (Join-Path $base 'gemlatch.exe') @exeArgs;" ^
  "  $rc = $LASTEXITCODE;" ^
  "  Write-Host '';" ^
  "  Write-Host ('[已停止] 网关已退出（退出码 ' + $rc + '）。') -ForegroundColor Cyan;" ^
  "  $after = (Read-Host '输入 k 清理当前端口占用并返回菜单，输入 r 返回菜单重启，直接回车退出').Trim();" ^
  "  if ($after -match '^(?i)(k|kill)$') { Stop-Port $port | Out-Null; continue };" ^
  "  if ($after -match '^(?i)r$') { continue };" ^
  "  exit $rc" ^
  "}"

set "RC=%ERRORLEVEL%"
echo.
if not "%RC%"=="0" (
    echo [退出] 退出码 %RC%，请查看上方信息。
    pause
)
endlocal
