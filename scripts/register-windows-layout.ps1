# Bypass Visual Studio's DeployAppRecipe.exe (System.Text.Json load failure).
# Use Windows PowerShell for the inbox Appx module.
$ErrorActionPreference = 'Stop'
$root = Join-Path $PSScriptRoot '..\examples\windows\windows'
$name = 'FileHashWindowsExample'

$layouts = @(Get-ChildItem -LiteralPath $root -Filter AppxManifest.xml -File -Recurse |
    Where-Object { $_.FullName -match '\\x64\\Release\\' } |
    Where-Object {
        $xml = [xml](Get-Content -LiteralPath $_.FullName -Raw)
        $xml.Package.Identity.Name -eq $name -and
            (Test-Path -LiteralPath (Join-Path $_.DirectoryName $xml.Package.Applications.Application.Executable) -PathType Leaf)
    })
if ($layouts.Count -ne 1) {
    throw "Expected one runnable x64 Release layout for $name, found $($layouts.Count): $($layouts.FullName)"
}
$layout = $layouts[0]
Write-Host "Registering $($layout.FullName)"

$unlock = 'HKLM:\SOFTWARE\Microsoft\Windows\CurrentVersion\AppModelUnlock'
if (-not (Test-Path $unlock)) { New-Item -Path $unlock -Force | Out-Null }
New-ItemProperty -Path $unlock -Name AllowDevelopmentWithoutDevLicense -PropertyType DWord -Value 1 -Force | Out-Null

# Install missing frameworks from the Release package output before registering
# the loose layout. Keep newer frameworks already installed on the runner.
Add-Type -AssemblyName System.IO.Compression.FileSystem
$dependencies = Get-ChildItem -LiteralPath $root -File -Recurse |
    Where-Object { $_.FullName -match '\\AppPackages\\.*\\Dependencies\\(x64|neutral)\\[^\\]+\.(appx|msix)$' }
foreach ($file in $dependencies) {
    $archive = [System.IO.Compression.ZipFile]::OpenRead($file.FullName)
    try {
        $manifest = New-Object System.Xml.XmlDocument
        $manifest.Load($archive.GetEntry('AppxManifest.xml').Open())
        $identity = $manifest.Package.Identity
    } finally {
        $archive.Dispose()
    }
    $installed = Get-AppxPackage -Name $identity.Name | Where-Object {
        $_.Architecture -eq $identity.ProcessorArchitecture -and [version]$_.Version -ge [version]$identity.Version
    }
    if (-not $installed) {
        Write-Host "Installing $($file.FullName)"
        Add-AppxPackage -Path $file.FullName
    }
}

Add-AppxPackage -Register -Path $layout.FullName
$package = Get-AppxPackage -Name $name
if ($package.InstallLocation -ne $layout.DirectoryName) {
    throw "Unexpected registered location for $name ($($package.InstallLocation))"
}
Write-Host "Registered $($package.PackageFullName)"
