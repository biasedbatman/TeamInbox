# Run as the same Windows user who encrypted the EXISTING token.
# Never pass the plaintext token as an argument or write it to output.
param(
  [Parameter(Mandatory)][string]$TokenPath,
  [ValidateRange(15,300)][int]$ClearAfterSeconds = 60
)
$ErrorActionPreference = 'Stop'
if (!$IsWindows) { throw 'Run this helper in PowerShell 7 on the original Windows workstation.' }
$resolved = (Resolve-Path -LiteralPath $TokenPath).Path
if (!(Test-Path -LiteralPath $resolved -PathType Leaf)) { throw 'Select the existing DPAPI token file.' }
$identity = [Security.Principal.WindowsIdentity]::GetCurrent()
$allowed = @($identity.User.Value, 'S-1-5-18')
foreach ($rule in (Get-Acl -LiteralPath $resolved).Access) {
  if ($rule.AccessControlType -ne 'Allow') { continue }
  $sid = $rule.IdentityReference.Translate([Security.Principal.SecurityIdentifier]).Value
  if ($sid -notin $allowed) { throw 'Token file ACL must allow only its Windows user and SYSTEM. Do not copy it to a shared folder.' }
}
$secure = $null
$pointer = [IntPtr]::Zero
$plain = $null
try {
  $secure = (Get-Content -Raw -LiteralPath $resolved).Trim() | ConvertTo-SecureString
  $pointer = [Runtime.InteropServices.Marshal]::SecureStringToBSTR($secure)
  $plain = [Runtime.InteropServices.Marshal]::PtrToStringBSTR($pointer)
  if ([string]::IsNullOrWhiteSpace($plain) -or $plain.Length -lt 32 -or $plain.Contains("`n") -or $plain.Contains("`r")) {
    throw 'The selected file is not a valid TeamInbox verification token.'
  }
  Set-Clipboard -Value $plain
  Write-Host "Existing verification token copied. Paste only into the existing Meta app webhook Verify token field. Clipboard will clear in $ClearAfterSeconds seconds if unchanged."
  for ($elapsed = 0; $elapsed -lt $ClearAfterSeconds; $elapsed++) { Start-Sleep -Seconds 1 }
  if ((Get-Clipboard -Raw) -ceq $plain) { Set-Clipboard -Value '' }
} finally {
  if ($pointer -ne [IntPtr]::Zero) { [Runtime.InteropServices.Marshal]::ZeroFreeBSTR($pointer) }
  if ($secure) { $secure.Dispose() }
  $plain = $null
}
