# Limpia el estado local de Respondus LockDown Browser (cache, sesion y llave HKCU).
#
# OJO: esto sirve cuando la prohibicion esta guardada en ESTA cuenta de Windows. Si la escuela
# la tiene del lado del servidor, hay que usar otra cuenta de Windows / otra compu o pedirle al
# administrador de licencias que la quite (codigo de referencia del aviso).
#
# Uso normal (cierra LockDown, respalda y borra):
#   powershell -ExecutionPolicy Bypass -File herramientas\limpiar_ban_lockdown.ps1
#
# Solo ver que haria, sin borrar nada:
#   powershell -ExecutionPolicy Bypass -File herramientas\limpiar_ban_lockdown.ps1 -SoloVer

param(
    [switch]$SoloVer
)

$ErrorActionPreference = "Stop"
$cache = Join-Path $env:LOCALAPPDATA "Respondus"
$clave = "HKCU:\Software\Respondus\Respondus LockDown Browser-2"
$respaldo = Join-Path ([Environment]::GetFolderPath("Desktop")) ("Respondus-respaldo-" + (Get-Date -Format "yyyyMMdd-HHmm") + ".zip")

Write-Host "LockDown Browser: limpieza local"
Write-Host "  cache: $cache"
Write-Host "  clave: $clave"

if ($SoloVer) {
    if (Test-Path $cache) { Write-Host "  (existe el cache)" } else { Write-Host "  (no hay cache)" }
    if (Test-Path $clave) { Write-Host "  (existe la clave)" } else { Write-Host "  (no hay clave)" }
    Write-Host "SoloVer: no se borro nada."
    exit 0
}

# 1. cerrar LockDown (y sus procesos hijos de CEF)
Get-Process LockDownBrowser -ErrorAction SilentlyContinue | Stop-Process -Force -ErrorAction SilentlyContinue
Start-Sleep -Milliseconds 800

# 2. respaldar el cache (por si hay que volver atras)
if (Test-Path $cache) {
    try {
        Compress-Archive -Path $cache -DestinationPath $respaldo -Force
        Write-Host "  respaldo: $respaldo"
    } catch {
        Write-Host "  (no se pudo respaldar: $($_.Exception.Message))"
    }
}

# 3. borrar cache y la clave del usuario
if (Test-Path $cache) { Remove-Item $cache -Recurse -Force }
if (Test-Path $clave) { Remove-Item $clave -Recurse -Force }

Write-Host "Listo. Abre LockDown Browser otra vez e inicia sesion."
Write-Host "Si sigue bloqueado, usa otra cuenta de Windows o pide que quiten el codigo de referencia."
