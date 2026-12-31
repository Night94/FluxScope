$ErrorActionPreference='Stop'
Add-Type -AssemblyName System.IO.Compression.FileSystem
$dest=Join-Path $PSScriptRoot (Get-Date -Format "'fluxscope_'yyyyMMdd_HHmmss'.zip'")
$zip=[IO.Compression.ZipFile]::Open($dest,'Create')
try {
 Get-ChildItem -LiteralPath $PSScriptRoot -Recurse -File -Force | ForEach-Object {
  $relative=$_.FullName.Substring($PSScriptRoot.Length+1).Replace('\','/')
  if($relative -notmatch '(^|/)(\.git|node_modules|\.cache|tmp|temp|coverage|__pycache__|\.npm|\.temp)(/|$)|\.(zip|scp|ima|img|adf|hfe|dsk|raw|ipf|imd|td0|log|tmp|bak|vfd|flp|swp)$|~$'){
   [void][IO.Compression.ZipFileExtensions]::CreateEntryFromFile($zip,$_.FullName,$relative)
  }
 }
} finally { $zip.Dispose() }
Write-Output $dest
