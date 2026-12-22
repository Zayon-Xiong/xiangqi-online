$urlFile = Join-Path $PSScriptRoot 'tunnel-url.txt'
if (-not (Test-Path $urlFile)) {
  Write-Host '还没有隧道地址，请先双击 start-tunnel.bat' -ForegroundColor Yellow
  Read-Host '按回车退出'
  exit
}
$url = (Get-Content $urlFile -Tail 1) -replace '^\[[^\]]+\]\s*', ''
$code = & 'C:\Windows\System32\curl.exe' -s -o NUL -w '%{http_code}' --max-time 20 ($url + '/api/health') 2>$null
Write-Host ''
Write-Host '  当前公网地址：' -ForegroundColor Cyan
Write-Host ('  ' + $url) -ForegroundColor Green
Write-Host ''
if ("$code" -eq '200') { Write-Host '  状态：正常可用' -ForegroundColor Green }
else { Write-Host '  状态：暂时不可用（守护脚本会自动重连，等 30 秒再运行本文件）' -ForegroundColor Yellow }
Write-Host ''
Write-Host '  把这个地址发给别人即可，手机流量也能打开。'
Write-Host '  首次打开若出现英文 Serveo Browser Warning，点 Continue to Site。'
Write-Host ''
Read-Host '按回车退出'