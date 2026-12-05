# Publica la app en Netlify y muestra el enlace para abrirla e instalarla en el móvil.
# Uso (desde la carpeta del proyecto):  powershell -ExecutionPolicy Bypass -File tools\publicar.ps1
# La primera vez pide tu token de Netlify y lo guarda solo en este PC (variable de usuario NETLIFY_TOKEN).
$ErrorActionPreference = "Stop"
$raiz = Split-Path $PSScriptRoot -Parent
Set-Location $raiz

$token = [Environment]::GetEnvironmentVariable("NETLIFY_TOKEN", "User")
if (-not $token) {
    $seguro = Read-Host "Pega tu token de Netlify (no se mostrara)" -AsSecureString
    $token = [Runtime.InteropServices.Marshal]::PtrToStringAuto([Runtime.InteropServices.Marshal]::SecureStringToBSTR($seguro))
    [Environment]::SetEnvironmentVariable("NETLIFY_TOKEN", $token, "User")
}

python tools/construir.py
if ($LASTEXITCODE -ne 0) { throw "Fallo al construir la app" }

$zip = Join-Path $raiz "dist\wr-picks-instalable.zip"
$idFile = Join-Path $raiz "tools\netlify-sitio.txt"
$cab = @{ Authorization = "Bearer $token" }
[Net.ServicePointManager]::SecurityProtocol = [Net.SecurityProtocolType]::Tls12

if (Test-Path $idFile) {
    $id = (Get-Content $idFile -Raw).Trim()
    $r = Invoke-RestMethod -Method Post -Uri "https://api.netlify.com/api/v1/sites/$id/deploys" -Headers $cab -ContentType "application/zip" -InFile $zip
    $sitio = Invoke-RestMethod -Uri "https://api.netlify.com/api/v1/sites/$id" -Headers $cab
} else {
    $sitio = Invoke-RestMethod -Method Post -Uri "https://api.netlify.com/api/v1/sites" -Headers $cab -ContentType "application/zip" -InFile $zip
    Set-Content -Path $idFile -Value $sitio.id -Encoding ascii
}
$url = $sitio.ssl_url
if (-not $url) { $url = $sitio.url }
Write-Host ""
Write-Host "LISTO. Abre este enlace en el movil e instalala:" -ForegroundColor Green
Write-Host $url -ForegroundColor Yellow
