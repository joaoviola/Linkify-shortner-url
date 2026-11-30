# Gera um .zip com separador "/" nos nomes das entradas.
#
# O Compress-Archive do Windows PowerShell 5.1 grava os caminhos com "\", o que
# faz o Linux extrair tudo achatado, com barras invertidas no nome do arquivo.
# Este script usa a API ZipArchive direto e escreve os nomes no formato certo.
#
# Chamado por deploy/empacotar.sh. Uso direto:
#   powershell -NoProfile -File deploy/zip-windows.ps1 -Origem C:\pasta -Destino C:\saida.zip

param(
  [Parameter(Mandatory = $true)][string]$Origem,
  [Parameter(Mandatory = $true)][string]$Destino
)

$ErrorActionPreference = "Stop"
Add-Type -AssemblyName System.IO.Compression
Add-Type -AssemblyName System.IO.Compression.FileSystem

$Origem = (Resolve-Path -LiteralPath $Origem).Path
$base = Split-Path -Parent $Origem

if (Test-Path -LiteralPath $Destino) { Remove-Item -LiteralPath $Destino -Force }

$fluxo = [System.IO.File]::Open($Destino, [System.IO.FileMode]::CreateNew)
try {
  $zip = New-Object System.IO.Compression.ZipArchive($fluxo, [System.IO.Compression.ZipArchiveMode]::Create)
  try {
    $total = 0
    Get-ChildItem -LiteralPath $Origem -Recurse -File -Force | ForEach-Object {
      # caminho relativo a pasta pai, com "/" como separador
      $nome = $_.FullName.Substring($base.Length + 1).Replace('\', '/')
      [System.IO.Compression.ZipFileExtensions]::CreateEntryFromFile(
        $zip, $_.FullName, $nome,
        [System.IO.Compression.CompressionLevel]::Optimal) | Out-Null
      $total++
    }
    Write-Output "$total arquivos compactados."
  } finally {
    $zip.Dispose()
  }
} finally {
  $fluxo.Dispose()
}
