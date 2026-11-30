[CmdletBinding()]
param(
    [Parameter(ValueFromRemainingArguments = $true)]
    [string[]]$Arguments
)

$ErrorActionPreference = "Stop"
$Tier = "base"
$Only = $null
$Pin = $false
$VerifyOnly = $false
$Failed = $false

function Show-Usage {
    Write-Output "Usage: .\fetch_models.ps1 --tier base|standard|high --only <name> --pin --verify-only"
    Write-Output "With --verify-only, every manifest entry is checked (or only the selected --only entry)."
    Write-Output "Otherwise --tier downloads that tier and all lower tiers."
}

for ($i = 0; $i -lt $Arguments.Count; $i++) {
    switch ($Arguments[$i].ToLowerInvariant()) {
        "--tier" {
            $i++
            if ($i -ge $Arguments.Count) { Show-Usage; exit 2 }
            $Tier = $Arguments[$i]
        }
        "--only" {
            $i++
            if ($i -ge $Arguments.Count) { Show-Usage; exit 2 }
            $Only = $Arguments[$i]
        }
        "--pin" { $Pin = $true }
        "--verify-only" { $VerifyOnly = $true }
        "--help" { Show-Usage; exit 0 }
        "-h" { Show-Usage; exit 0 }
        default { Write-Error "Unknown option: $($Arguments[$i])"; Show-Usage; exit 2 }
    }
}

if ($Tier -notin @("base", "standard", "high")) {
    Write-Error "Invalid tier '$Tier'; expected base, standard, or high."
    exit 2
}

$ScriptDirectory = Split-Path -Parent $MyInvocation.MyCommand.Path
$RootDirectory = Split-Path -Parent $ScriptDirectory
$ModelsDirectory = Join-Path $RootDirectory "models"
$ManifestPath = Join-Path $ModelsDirectory "manifest.json"
if (-not (Test-Path -LiteralPath $ManifestPath -PathType Leaf)) {
    Write-Error "Model manifest not found: $ManifestPath"
    exit 2
}

$Curl = Get-Command "curl.exe" -ErrorAction SilentlyContinue
if (-not $Curl) {
    Write-Error "curl.exe is required for resumable model downloads."
    exit 2
}

$Manifest = Get-Content -LiteralPath $ManifestPath -Raw | ConvertFrom-Json
$Rank = @{ base = 1; standard = 2; high = 3 }
$Entries = @($Manifest.models | Where-Object {
    $matchesOnly = (-not $Only) -or ($_.name -eq $Only) -or ($_.model -eq $Only)
    $matchesTier = $VerifyOnly -or ($Rank[$_.tier] -le $Rank[$Tier])
    $matchesOnly -and $matchesTier
})
if ($Entries.Count -eq 0) {
    Write-Error "No manifest entries match the requested tier/name."
    exit 2
}

function Save-Manifest {
    $json = ConvertTo-Json -InputObject $Manifest -Depth 10
    $encoding = New-Object -TypeName System.Text.UTF8Encoding -ArgumentList $false
    [System.IO.File]::WriteAllText($ManifestPath, $json + [Environment]::NewLine, $encoding)
}

function Get-Sha256([string]$Path) {
    return (Get-FileHash -LiteralPath $Path -Algorithm SHA256).Hash.ToLowerInvariant()
}

function Expand-ModelArchive([string]$ArchivePath, [string]$Destination) {
    if ($ArchivePath.EndsWith(".zip", [StringComparison]::OrdinalIgnoreCase)) {
        Expand-Archive -LiteralPath $ArchivePath -DestinationPath $Destination -Force
    }
    elseif ($ArchivePath.EndsWith(".tar.bz2", [StringComparison]::OrdinalIgnoreCase) -or
            $ArchivePath.EndsWith(".tbz2", [StringComparison]::OrdinalIgnoreCase)) {
        & tar.exe -xjf $ArchivePath -C $Destination
        if ($LASTEXITCODE -ne 0) { throw "Could not extract archive: $ArchivePath" }
    }
    elseif ($ArchivePath.EndsWith(".tar.gz", [StringComparison]::OrdinalIgnoreCase) -or
            $ArchivePath.EndsWith(".tgz", [StringComparison]::OrdinalIgnoreCase)) {
        & tar.exe -xzf $ArchivePath -C $Destination
        if ($LASTEXITCODE -ne 0) { throw "Could not extract archive: $ArchivePath" }
    }
    elseif ($ArchivePath.EndsWith(".tar.xz", [StringComparison]::OrdinalIgnoreCase) -or
            $ArchivePath.EndsWith(".txz", [StringComparison]::OrdinalIgnoreCase)) {
        & tar.exe -xJf $ArchivePath -C $Destination
        if ($LASTEXITCODE -ne 0) { throw "Could not extract archive: $ArchivePath" }
    }
}

Write-Output ("{0,-34} {1,14}  {2}" -f "MODEL", "SIZE (bytes)", "STATUS")
Write-Output ("{0,-34} {1,14}  {2}" -f ("-" * 34), ("-" * 14), ("-" * 10))

foreach ($entry in $Entries) {
    $destination = [System.IO.Path]::GetFullPath((Join-Path $ModelsDirectory $entry.destination))
    $modelsRoot = [System.IO.Path]::GetFullPath($ModelsDirectory) + [System.IO.Path]::DirectorySeparatorChar
    if (-not $destination.StartsWith($modelsRoot, [StringComparison]::OrdinalIgnoreCase) -or
        [System.IO.Path]::GetFileName($entry.filename) -ne $entry.filename) {
        Write-Error "Unsafe destination or filename in manifest: $($entry.name)"
        exit 2
    }

    $target = Join-Path $destination $entry.filename
    New-Item -ItemType Directory -Path $destination -Force | Out-Null
    $status = "MISSING"

    if (Test-Path -LiteralPath $target -PathType Leaf) {
        if ($entry.sha256 -eq "PIN_ME") {
            if ($Pin) {
                $digest = Get-Sha256 $target
                Write-Warning "Pinning $($entry.name); confirm you manually verified this exact upstream file."
                $entry.sha256 = $digest
                $entry | Add-Member -NotePropertyName hash_source -NotePropertyValue "Locally computed SHA-256; manually verified before --pin" -Force
                Save-Manifest
                $status = "OK"
            }
            else {
                $status = "UNPINNED"
                Write-Warning "$($entry.name) has no verified SHA-256 (PIN_ME); file is not trusted."
            }
        }
        else {
            $actual = Get-Sha256 $target
            if ($actual -ne $entry.sha256.ToLowerInvariant()) {
                Write-Warning "BAD HASH: $($entry.name); deleting the tampered file."
                Remove-Item -LiteralPath $target -Force
                $status = "BAD HASH"
                $Failed = $true
            }
            else {
                $status = "OK"
            }
        }
    }
    elseif (-not $VerifyOnly) {
        Write-Output "Downloading $($entry.name)..."
        & $Curl.Source --fail --location --retry 3 --continue-at - --output $target $entry.download_url
        if ($LASTEXITCODE -ne 0) {
            Write-Warning "Download failed for $($entry.name); any partial file is retained for resume."
            $status = "MISSING"
            $Failed = $true
        }
        elseif ($entry.sha256 -eq "PIN_ME") {
            $digest = Get-Sha256 $target
            if ($Pin) {
                Write-Warning "Pinning $($entry.name); confirm you manually verified this exact upstream file."
                $entry.sha256 = $digest
                $entry | Add-Member -NotePropertyName hash_source -NotePropertyValue "Locally computed SHA-256; manually verified before --pin" -Force
                Save-Manifest
                $status = "OK"
            }
            else {
                $status = "UNPINNED"
                Write-Warning "$($entry.name) has no verified SHA-256 (PIN_ME); downloaded file is not trusted."
            }
        }
        else {
            $actual = Get-Sha256 $target
            if ($actual -ne $entry.sha256.ToLowerInvariant()) {
                Write-Warning "BAD HASH: $($entry.name); deleting the downloaded file."
                Remove-Item -LiteralPath $target -Force
                $status = "BAD HASH"
                $Failed = $true
            }
            else {
                $status = "OK"
            }
        }

    }
    else {
        Write-Output "MISSING: $($entry.name)"
    }

    if ((Test-Path -LiteralPath $target -PathType Leaf) -and $status -eq "OK") {
        try {
            Expand-ModelArchive $target $destination
        }
        catch {
            Write-Warning $_
            $status = "MISSING"
            $Failed = $true
        }
    }

    Write-Output ("{0,-34} {1,14}  {2}" -f $entry.name, $entry.size, $status)
    if ($status -eq "BAD HASH") { $Failed = $true }
}

if ($Failed) { exit 1 }
