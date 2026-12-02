# Skroty aplikacji Pulpit nauczyciela (uzywane przez ZAINSTALUJ.bat i ODINSTALUJ.bat).
param([string]$Exe, [switch]$Usun)
$ErrorActionPreference = 'Continue'
$shell = New-Object -ComObject WScript.Shell
$name = 'Pulpit nauczyciela.lnk'
$places = @([Environment]::GetFolderPath('Desktop'), [Environment]::GetFolderPath('Programs'))
# Stary skrot z wersji 1.2.0 w folderze Autostart dublowalby autostart aplikacji.
$startup = [Environment]::GetFolderPath('Startup')
Get-ChildItem -Path $startup -Filter *.lnk -ErrorAction SilentlyContinue | ForEach-Object {
  $target = $shell.CreateShortcut($_.FullName).TargetPath
  if ($target -like '*\Pulpit nauczyciela.exe') {
    Remove-Item -LiteralPath $_.FullName -Force
    Write-Host "Usunieto stary skrot autostartu: $($_.Name)"
  }
}
if ($Usun) {
  foreach ($dir in $places) { Remove-Item -LiteralPath (Join-Path $dir $name) -Force -ErrorAction SilentlyContinue }
  # Wpis autostartu dodany przez aplikacje.
  $run = 'HKCU:\Software\Microsoft\Windows\CurrentVersion\Run'
  $values = Get-ItemProperty -Path $run -ErrorAction SilentlyContinue
  if ($values) {
    $values.PSObject.Properties | Where-Object { $_.Value -is [string] -and $_.Value -like '*Pulpit nauczyciela.exe*' } | ForEach-Object {
      Remove-ItemProperty -Path $run -Name $_.Name -ErrorAction SilentlyContinue
    }
  }
  exit 0
}
foreach ($dir in $places) {
  $link = $shell.CreateShortcut((Join-Path $dir $name))
  $link.TargetPath = $Exe
  $link.WorkingDirectory = Split-Path -Parent $Exe
  $link.Description = 'Pulpit nauczyciela - plan, zastepstwa i ekran TV'
  $link.Save()
}
