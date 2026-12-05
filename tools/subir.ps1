# Sube los cambios a GitHub: la web se publica sola y la app se actualiza al abrirla.
# Uso: powershell -ExecutionPolicy Bypass -File tools\subir.ps1 "mensaje"
param([string]$msg = "Actualizar WR Picks")
$env:Path += ";$env:LOCALAPPDATA\Programs\MinGit\cmd;$env:LOCALAPPDATA\Programs\gh\bin"
Set-Location (Split-Path $PSScriptRoot -Parent)
git add -A; git commit -q -m $msg; git push -q
Write-Host "Subido. Web: https://repairorly22.github.io/wr-picks/"
