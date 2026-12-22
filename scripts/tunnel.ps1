# 公网隧道守护脚本：SSH 把本机 3000 端口映射到 serveo.net
# 三层守护：① ssh 进程退出就重连；② 每分钟用公网地址自检，连续失效主动重连；
#          ③ 固定子域名：密钥注册后可长期使用 https://xiangqi-zxy.serveo.net
$ErrorActionPreference = 'Continue'

$ssh = 'C:\Windows\System32\OpenSSH\ssh.exe'
$curl = 'C:\Windows\System32\curl.exe'
$key = Join-Path $env:USERPROFILE '.ssh\serveo_xiangqi'
$out = Join-Path $PSScriptRoot 'tunnel.out.log'
$err = Join-Path $PSScriptRoot 'tunnel.err.log'
$urlFile = Join-Path $PSScriptRoot 'tunnel-url.txt'
$knownHosts = Join-Path $PSScriptRoot 'tunnel_known_hosts'
$sub = 'xiangqi-zxy'

Write-Host '============================================'
Write-Host '  公网隧道守护中（关闭本窗口即断开）'
Write-Host '  公网地址写入 scripts\tunnel-url.txt'
if (Test-Path $key) {
  Write-Host ('  申请固定地址：https://' + $sub + '.serveo.net')
} else {
  Write-Host '  未找到专用密钥，使用随机地址'
}
Write-Host '============================================'

function Probe($url) {
  if (-not $url) { return $false }
  $code = & $curl -s -o NUL -w '%{http_code}' --max-time 20 ($url + '/api/health') 2>$null
  return ("$code" -eq '200')
}

while ($true) {
  Remove-Item $out, $err -Force -ErrorAction SilentlyContinue
  $tunnelArgs = @()
  if (Test-Path $key) {
    $tunnelArgs += @('-i', $key, '-o', 'IdentitiesOnly=yes', '-R', ($sub + ':80:127.0.0.1:3000'))
  } else {
    $tunnelArgs += @('-R', '80:127.0.0.1:3000')
  }
  $p = Start-Process -FilePath $ssh -ArgumentList (@(
    '-p', '443',
    '-o', 'StrictHostKeyChecking=no',
    '-o', "UserKnownHostsFile=$knownHosts",
    '-o', 'ServerAliveInterval=30',
    '-o', 'ServerAliveCountMax=3',
    '-o', 'ExitOnForwardFailure=yes'
  ) + $tunnelArgs + @('serveo.net')) `
    -RedirectStandardOutput $out -RedirectStandardError $err -WindowStyle Hidden -PassThru

  $url = ''
  for ($i = 0; $i -lt 30; $i++) {
    Start-Sleep -Seconds 2
    if (Test-Path $out) {
      # 只认真正承载流量的地址，跳过 console.serveo.net 这类提示链接
      $hit = Select-String -Path $out -Pattern 'https://[a-z0-9-]+\.serveousercontent\.com' -AllMatches -ErrorAction SilentlyContinue | Select-Object -First 1
      if (-not $hit) {
        $hit = Select-String -Path $out -Pattern 'https://(?!console)[a-z0-9-]+\.serveo\.net' -AllMatches -ErrorAction SilentlyContinue | Select-Object -First 1
      }
      if ($hit) { $url = $hit.Matches[0].Value; break }
    }
    if ($p.HasExited) { break }
  }

  $ok = $false
  if ($url) {
    for ($k = 0; $k -lt 4; $k++) {
      Start-Sleep -Seconds 3
      if (Probe $url) { $ok = $true; break }
    }
  }

  if (-not $ok) {
    Write-Host ('[' + (Get-Date -Format 'HH:mm:ss') + '] 隧道没能正常响应，重连中…')
    if (-not $p.HasExited) { $p.Kill() }
    Start-Sleep -Seconds 5
    continue
  }

  $line = '[' + (Get-Date -Format 'yyyy-MM-dd HH:mm:ss') + '] ' + $url
  Add-Content -Path $urlFile -Value $line -Encoding UTF8
  Write-Host ''
  Write-Host ('  公网地址：' + $url)
  Write-Host '  （把这个网址发给任何人，手机流量也能打开；关闭窗口即断开）'
  Write-Host ''

  $fails = 0
  while (-not $p.HasExited) {
    Start-Sleep -Seconds 60
    if ($p.HasExited) { break }
    if (Probe $url) { $fails = 0 }
    else {
      $fails++
      Write-Host ('[' + (Get-Date -Format 'HH:mm:ss') + '] 自检失败 ' + $fails + '/3')
      if ($fails -ge 3) {
        Write-Host ('[' + (Get-Date -Format 'HH:mm:ss') + '] 隧道已失效，主动重连…')
        $p.Kill()
        break
      }
    }
  }

  if (-not $p.HasExited) { $p.WaitForExit() }
  Write-Host ('[' + (Get-Date -Format 'HH:mm:ss') + '] 隧道已断开，5 秒后自动重连…')
  Start-Sleep -Seconds 5
}
