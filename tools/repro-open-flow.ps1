# 有毒子集重放：nav / paint 会往共享窗口写 ?writer= 与会话，project-modal 清会话，
# open-flow 自己起 writer。`isolate:false` 下谁最后写谁算数——旧版 open-flow 只 saveWriter，
# 赢不过残留查询就会把仓库的 projects/demo 写进 root。怀疑复发时跑这条，压载可选。
#
# 用法：
#   powershell -NoProfile -File tools/repro-open-flow.ps1            # 10 轮
#   powershell -NoProfile -File tools/repro-open-flow.ps1 -Runs 30 -Burners 3
param(
  [int]$Runs = 10,
  [int]$Burners = 0
)
$repo = Split-Path $PSScriptRoot -Parent
Set-Location $repo

$files = @(
  'tests/host/nav.test.ts',
  'tests/host/paint.test.tsx',
  'tests/integration/project-modal.test.tsx',
  'tests/integration/open-flow.test.tsx'
)

$burnPids = @()
for ($i = 0; $i -lt $Burners; $i++) {
  $p = Start-Process -FilePath 'powershell.exe' -ArgumentList '-NoProfile','-Command','$e=[Math]::Sqrt(1); $end=(Get-Date).AddSeconds(1200); while((Get-Date) -lt $end){ for($j=0;$j -lt 200000;$j++){ $e=[Math]::Sqrt($e+1.0000001) } }' -PassThru -WindowStyle Hidden
  $burnPids += $p.Id
}

$fail = 0
try {
  for ($r = 1; $r -le $Runs; $r++) {
    $out = & { npx vitest run @files 2>&1 | Out-String }
    $code = $LASTEXITCODE
    $flowBad = $out -match 'Received: "E:\\github\\animation-pipeline\\projects\\demo"' -or ($out -match 'open-flow\.test\.tsx.*1 failed')
    if ($flowBad) {
      $fail++
      Write-Output ("RUN {0}/{1}: OPEN-FLOW FAIL" -f $r, $Runs)
      $out | Out-File -FilePath ("repro-open-flow-fail-{0}.log" -f $r) -Encoding utf8
    } else {
      $summ = ($out -split "`n" | Select-String -Pattern 'Test Files|Tests\s' | ForEach-Object { $_.Line.Trim() }) -join ' | '
      Write-Output ("RUN {0}/{1}: open-flow OK  {2}" -f $r, $Runs, $summ)
    }
  }
} finally {
  $burnPids | ForEach-Object { try { Stop-Process -Id $_ -Force -ErrorAction SilentlyContinue } catch {} }
}
Write-Output ("SUMMARY open-flow fails=$fail of $Runs")
