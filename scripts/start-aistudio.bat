@echo off
setlocal EnableExtensions
chcp 65001 >nul

rem GemLatch AI Studio Bridge - Windows double-click launcher.
rem Place in the same folder as gemlatch.exe and allowlist.toml.

set "BASE_DIR=%~dp0"
set "RUNTIME_DIR=%BASE_DIR%.runtime"
set "LAST_FILE=%RUNTIME_DIR%\last-aistudio-workspace.txt"
set "WORKSPACE="
set "LAST_WS="
set "INPUT="

if exist "%LAST_FILE%" (
    for /f "usebackq delims=" %%A in ("%LAST_FILE%") do set "LAST_WS=%%A"
)

echo ========================================================
echo   GemLatch AI Studio Bridge (localhost:3006)
echo ========================================================
echo.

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

if defined LAST_WS (
    echo 上次使用的项目目录:
    echo     %LAST_WS%
    echo.
    echo 直接按回车复用，或把新项目文件夹拖进窗口后回车:
) else (
    echo 请粘贴或直接把目标项目文件夹拖进窗口，然后按回车:
)
set /p "INPUT="

if defined INPUT (
    set "WORKSPACE=%INPUT%"
) else (
    set "WORKSPACE=%LAST_WS%"
)

if defined WORKSPACE set "WORKSPACE=%WORKSPACE:"=%"

:strip_trailing_bs
if not defined WORKSPACE goto after_strip_bs
if "%WORKSPACE:~-1%"=="\" (
    if not "%WORKSPACE:~1,2%"==":\" goto do_strip_bs
    if not "%WORKSPACE:~3,1%"=="" goto do_strip_bs
)
goto after_strip_bs
:do_strip_bs
set "WORKSPACE=%WORKSPACE:~0,-1%"
goto strip_trailing_bs
:after_strip_bs

if not defined WORKSPACE (
    echo.
    echo [错误] 未提供项目目录，已退出。
    pause
    exit /b 1
)

if not exist "%WORKSPACE%\NUL" (
    echo.
    echo [错误] 目录不存在: %WORKSPACE%
    pause
    exit /b 1
)

if not exist "%RUNTIME_DIR%" mkdir "%RUNTIME_DIR%" >nul 2>&1
> "%LAST_FILE%" echo %WORKSPACE%

echo.
echo 正在启动本地网关: http://127.0.0.1:3006
echo 工作区目录: %WORKSPACE%
echo.
echo 提示:
echo   1. 同目录下会自动生成 secret.key，用记事本打开复制 43 位密码贴到 AI Studio 右下角面板即可。
echo   2. 使用期间请保持此窗口不要关闭；按 Ctrl+C 可安全停止。
echo.

"%BASE_DIR%gemlatch.exe" --root "%WORKSPACE%" --port 3006 %*
set "RC=%ERRORLEVEL%"

echo.
if not "%RC%"=="0" (
    echo [退出] gemlatch.exe 以退出码 %RC% 结束，请检查上方输出。
) else (
    echo [已停止] GemLatch 已正常退出。
)
pause
endlocal
