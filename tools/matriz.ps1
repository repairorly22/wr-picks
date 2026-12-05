# Precalcula todos los duelos (Barón, Mid, ADC) y escribe data/matriz.js.
# Uso: powershell -ExecutionPolicy Bypass -File tools\matriz.ps1
$ErrorActionPreference = "Stop"
$raiz = Split-Path $PSScriptRoot -Parent
$chrome = @("$env:ProgramFiles\Google\Chrome\Application\chrome.exe", "${env:ProgramFiles(x86)}\Microsoft\Edge\Application\msedge.exe") | Where-Object { Test-Path $_ } | Select-Object -First 1
if (-not $chrome) { throw "No encuentro Chrome ni Edge" }
$url = "file:///" + ((Join-Path $PSScriptRoot "matriz.html") -replace '\\', '/')
$perfil = Join-Path $env:TEMP "wrpicks-headless"
$html = & $chrome --headless=new --disable-gpu --no-first-run "--user-data-dir=$perfil" --allow-file-access-from-files --virtual-time-budget=600000 --dump-dom $url 2>$null | Out-String
$i = $html.IndexOf("MATRIZ_INICIO"); $j = $html.IndexOf("MATRIZ_FIN")
if ($i -lt 0 -or $j -lt 0) { throw ("No se pudo calcular la matriz: " + $html.Substring(0, [Math]::Min(2000, $html.Length))) }
$json = $html.Substring($i + 13, $j - $i - 13)
$ms = ($html.Substring($j + 10) -split '<')[0]
$cab = "// Duelos precalculados por línea (tools/matriz.ps1). Si cambian datos, runas o motor, la firma no coincide y la app recalcula en vivo.`n"
[IO.File]::WriteAllText((Join-Path $raiz "data\matriz.js"), $cab + "window.MATRIZ = " + $json + ";`n", (New-Object Text.UTF8Encoding $false))
Write-Host "OK -> data/matriz.js ($([Math]::Round($json.Length / 1024)) KB, $ms ms)"
