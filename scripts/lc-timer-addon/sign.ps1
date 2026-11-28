# Sign the add-on as unlisted (private) and, with -Release, publish it for auto-update.
# Windows-only helper: the AMO key is read from a DPAPI-encrypted file outside the repo
# (only your Windows account can decrypt it) and passed to web-ext through
# process-only environment variables. It is never written to the repo.
#
# One-time setup (PowerShell):
#   New-Item -ItemType Directory -Force $HOME\.secrets | Out-Null
#   Get-Credential -Message "User = JWT issuer, Password = JWT secret" | Export-Clixml $HOME\.secrets\amo-credential.xml
#
# Each update:
#   1. bump "version" in manifest.json (AMO rejects a version it has already signed)
#   2. powershell -ExecutionPolicy Bypass -File scripts\lc-timer-addon\sign.ps1 -Release
#      -> signs, uploads the .xpi as GitHub release lc-timer-v<version>, adds it to updates.json
#   3. commit updates.json + manifest.json and push to main. Firefox updates itself within a day.
# Without -Release it only signs; install the .xpi from web-ext-artifacts\ by hand.
param([switch]$Release)
$ErrorActionPreference = "Stop"
$repo = "ogundimo/interview-prep"
$addonId = "lc-timer@prep.local"

$credPath = Join-Path $env:USERPROFILE ".secrets\amo-credential.xml"
if (-not (Test-Path $credPath)) { throw "No AMO key at $credPath. See the setup steps at the top of this script." }
$version = (Get-Content -Raw (Join-Path $PSScriptRoot "manifest.json") | ConvertFrom-Json).version
$tag = "lc-timer-v$version"
if ($Release) {
    gh release view $tag --repo $repo *> $null
    if ($LASTEXITCODE -eq 0) { throw "Release $tag already exists. Bump the version in manifest.json first." }
}

$cred = Import-Clixml $credPath
$env:WEB_EXT_API_KEY = $cred.UserName
$env:WEB_EXT_API_SECRET = $cred.GetNetworkCredential().Password
try {
    Push-Location $PSScriptRoot
    npx --yes web-ext@8 sign --channel unlisted --artifacts-dir web-ext-artifacts `
        --ignore-files sign.ps1 updates.json MAINTENANCE.md "web-ext-artifacts/**"
    if ($LASTEXITCODE -ne 0) { throw "web-ext sign failed (exit $LASTEXITCODE)" }
} finally {
    Pop-Location
    Remove-Item Env:WEB_EXT_API_KEY, Env:WEB_EXT_API_SECRET -ErrorAction SilentlyContinue
}

$artifacts = Join-Path $PSScriptRoot "web-ext-artifacts"
$signed = Get-ChildItem $artifacts -Filter "*-$version.xpi" | Where-Object { $_.Name -notlike "lc-timer-*" } |
    Sort-Object LastWriteTime | Select-Object -Last 1
if (-not $signed) { throw "Signed .xpi for $version not found in $artifacts" }
$xpi = Join-Path $artifacts "lc-timer-$version.xpi"
Copy-Item $signed.FullName $xpi -Force
Write-Host "Signed: $xpi"
if (-not $Release) { Write-Host "Open it in Firefox to install."; exit 0 }

gh release create $tag $xpi --repo $repo --title "LC Timer $version" `
    --notes "Signed (unlisted) build of the LC Timer Firefox add-on. Installed copies update automatically via updates.json."
if ($LASTEXITCODE -ne 0) { throw "gh release create failed (exit $LASTEXITCODE)" }

$updatesPath = Join-Path $PSScriptRoot "updates.json"
$updates = Get-Content -Raw $updatesPath | ConvertFrom-Json
$minVersion = (Get-Content -Raw (Join-Path $PSScriptRoot "manifest.json") | ConvertFrom-Json).browser_specific_settings.gecko.strict_min_version
$entry = [pscustomobject]@{
    version = $version
    update_link = "https://github.com/$repo/releases/download/$tag/lc-timer-$version.xpi"
    applications = @{ gecko = @{ strict_min_version = $minVersion } }
}
$list = @($updates.addons.$addonId.updates | Where-Object { $_.version -ne $version }) + $entry
$updates.addons.$addonId.updates = $list
[IO.File]::WriteAllText($updatesPath, ($updates | ConvertTo-Json -Depth 6) + "`n", (New-Object Text.UTF8Encoding $false))
Write-Host "Released $tag and added it to updates.json. Commit updates.json + manifest.json and push to main."
