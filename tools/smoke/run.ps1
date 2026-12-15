# 剪辑页冒烟：一键复位工程 + 起服务 + 跑十三套脚本
#
# 用法：pwsh -File tools/smoke/run.ps1
#   -SkipServe  服务已经活着时跳过启动
# 前置：python 带 playwright（本机 E:\miniconda3\python.exe），playwright 已装 chromium。
param(
  [string]$Python = "E:/miniconda3/python.exe",
  [switch]$SkipServe
)

$ErrorActionPreference = "Stop"
$repo = Resolve-Path (Join-Path $PSScriptRoot "..\..")
Set-Location $repo

# 1. 复位：每次都从 demo 拷一份，别在上一轮改过的工程上跑
if (Test-Path "projects\_m5check") { Remove-Item "projects\_m5check" -Recurse -Force }
Copy-Item "projects\demo" "projects\_m5check" -Recurse
Write-Host "[smoke] 已复位 projects\_m5check" -ForegroundColor DarkGray

# 2. 服务：5199 vite（页面）+ 5180 writer（落盘）
function Test-Url($url) {
  try { (Invoke-WebRequest -Uri $url -TimeoutSec 4 -UseBasicParsing).StatusCode -ge 200 } catch { $false }
}

if (-not $SkipServe) {
  if (-not (Test-Url "http://localhost:5199/")) {
    Start-Process -WindowStyle Hidden pwsh -ArgumentList '-NoProfile', '-Command',
      "Set-Location '$repo'; npx vite --port 5199 --strictPort *> `$env:TEMP\vite5199.log"
    Write-Host "[smoke] 起 vite（日志 %TEMP%\vite5199.log）" -ForegroundColor DarkGray
  }
  if (-not (Test-Url "http://127.0.0.1:5180/scene")) {
    Start-Process -WindowStyle Hidden pwsh -ArgumentList '-NoProfile', '-Command',
      "Set-Location '$repo'; `$env:PORT='5180'; node writer/server.mjs --project projects/_m5check *> `$env:TEMP\writer5180.log"
    Write-Host "[smoke] 起 writer（日志 %TEMP%\writer5180.log）" -ForegroundColor DarkGray
  }
  for ($i = 0; $i -lt 30; $i += 1) {
    if ((Test-Url "http://localhost:5199/") -and (Test-Url "http://127.0.0.1:5180/scene")) { break }
    Start-Sleep -Milliseconds 500
  }
}

# 3. 十三套脚本：流程 / 定位与末尾 / 删块 / 段条与播放头 / 字幕 / 段表 / 播后操作 / 长段与空段 / 跨段承接 / 姿态逐帧 / 两页互跳 / 拖动不回弹 / 写盘失败回滚
$suites = @("m5-flow.py", "m5-seek.py", "m5-del.py", "m5-scrub.py", "m5-subs.py", "m6-segment.py", "m7-postplay.py", "m8-timeline.py", "m9-carry.py", "m10-pose.py", "m11-nav.py", "m12-drag.py", "m13-rollback.py")
$failed = @()
foreach ($suite in $suites) {
  Write-Host "`n===== $suite =====" -ForegroundColor Cyan
  & $Python (Join-Path $PSScriptRoot $suite)
  if ($LASTEXITCODE -ne 0) { $failed += $suite }
}

Write-Host ""
if ($failed.Count -eq 0) {
  Write-Host "[smoke] 十三套全绿" -ForegroundColor Green
} else {
  Write-Host "[smoke] 红：$($failed -join ', ')" -ForegroundColor Red
  exit 1
}
