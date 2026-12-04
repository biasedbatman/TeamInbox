param(
  [Parameter(Mandatory)][ValidateSet('List','Approve','Decline','RecordUsage','Configure')][string]$Action,
  [guid]$RequestId,
  [string]$UsageFile,
  [ValidateRange(1,10000)][int]$MaxEnterprises,
  [ValidateRange(1,100000)][int]$MaxUsers,
  [ValidateRange(1,500000000)][long]$MaxDatabaseBytes,
  [ValidateRange(1,99)][int]$WarnPercent,
  [ValidateSet('true','false')][string]$Pause
)
$ErrorActionPreference = 'Stop'
$root = Join-Path $env:LOCALAPPDATA 'TeamInbox-Demo'
$secure = (Get-Content -Raw -LiteralPath (Join-Path $root 'hosted-cli-token.dpapi')).Trim() | ConvertTo-SecureString
try {
  $authHeaders = @{ Authorization = 'Bearer ' + [System.Net.NetworkCredential]::new('', $secure).Password }
  $ref = 'iyahedeckviyvddcisnb'
  $base = "https://api.supabase.com/v1/projects/$ref"
  $project = Invoke-RestMethod -Uri $base -Headers $authHeaders
  if ($project.name -ne 'teaminbox-demo' -or ($project.ref -ne $ref -and $project.id -ne $ref)) { throw 'Unexpected Supabase project' }

  function Query([string]$Sql, [bool]$ReadOnly = $false) {
    Invoke-RestMethod -Uri "$base/database/query" -Method Post -Headers $authHeaders -ContentType 'application/json' -Body (
      @{query=$Sql;read_only=$ReadOnly} | ConvertTo-Json -Compress
    )
  }

  if ($Action -eq 'List') {
    Query "SELECT r.id, r.enterprise, r.administrator, r.mobile, r.email, r.submitted_at, r.decision, i.expires_at, i.used_at FROM public.enterprise_registration_requests r LEFT JOIN public.enterprise_registration_invites i ON i.request_id=r.id WHERE r.decision IS NULL OR (r.decision='approved' AND i.used_by IS NULL) ORDER BY submitted_at;" $true
  } elseif ($Action -eq 'Decline') {
    if (!$RequestId) { throw 'RequestId is required' }
    Query "UPDATE public.enterprise_registration_requests SET decision='declined' WHERE id='$RequestId' AND decision IS NULL RETURNING id;"
  } elseif ($Action -eq 'Approve') {
    if (!$RequestId) { throw 'RequestId is required' }
    $directory = Join-Path $root 'hosted-fixtures'
    $allowed = @('NT AUTHORITY\SYSTEM',[Security.Principal.WindowsIdentity]::GetCurrent().Name)
    if ((Get-Acl -LiteralPath $directory).Access | Where-Object { $_.AccessControlType -eq 'Allow' -and $_.IdentityReference.Value -notin $allowed }) {
      throw 'Invitation output directory must be private'
    }
    $secret = [Convert]::ToHexString([Security.Cryptography.RandomNumberGenerator]::GetBytes(32)).ToLowerInvariant()
    $hash = [Convert]::ToHexString([Security.Cryptography.SHA256]::HashData([Text.Encoding]::UTF8.GetBytes($secret))).ToLowerInvariant()
    $result = Query "WITH approved AS (UPDATE public.enterprise_registration_requests SET decision='approved' WHERE id='$RequestId' AND decision IS DISTINCT FROM 'declined' RETURNING id) INSERT INTO public.enterprise_registration_invites(token_hash,expires_at,request_id) SELECT '$hash',now()+interval '7 days',id FROM approved ON CONFLICT (request_id) WHERE request_id IS NOT NULL DO UPDATE SET token_hash=excluded.token_hash,expires_at=excluded.expires_at WHERE enterprise_registration_invites.used_by IS NULL AND enterprise_registration_invites.expires_at <= now() RETURNING expires_at;"
    if (!$result) { throw 'Request unavailable, already redeemed, or still has a valid invitation' }
    $path = Join-Path $directory "registration-$RequestId.txt"
    [IO.File]::WriteAllText($path, "https://teaminbox.onrender.com/register#invite=$secret`r`nExpires $($result.expires_at)`r`nShare privately with the verified requester.`r`n")
    "Invitation saved to $path"
  } elseif ($Action -eq 'Configure') {
    $changes = @(
      if ($MaxEnterprises) {"max_enterprises=$MaxEnterprises"}
      if ($MaxUsers) {"max_users=$MaxUsers"}
      if ($MaxDatabaseBytes) {"max_database_bytes=$MaxDatabaseBytes"}
      if ($WarnPercent) {"warn_percent=$WarnPercent"}
      if ($Pause) {"provider_paused=$Pause"}
    )
    if (!$changes) { throw 'Supply a capacity setting' }
    Query "UPDATE public.teaminbox_capacity SET $($changes -join ',') WHERE singleton RETURNING max_enterprises,max_users,max_database_bytes,warn_percent,provider_paused;"
  } else {
    if (!$UsageFile) { throw 'UsageFile is required' }
    $metrics = Get-Content -Raw -LiteralPath $UsageFile | ConvertFrom-Json -AsHashtable
    $names = @('render_hours','render_build_minutes','render_bandwidth_gb','supabase_egress_gb','supabase_edge_invocations','realtime_peak')
    foreach ($name in $metrics.Keys) {
      if ($name -notin $names -or $metrics[$name].used -lt 0 -or $metrics[$name].limit -le 0) { throw 'Invalid metered usage reading' }
      $metrics[$name].sampled_at = [DateTimeOffset]::Parse($metrics[$name].sampled_at).ToString('o')
    }
    $json = ($metrics | ConvertTo-Json -Compress -Depth 5).Replace("'", "''")
    $state = Query "UPDATE public.teaminbox_capacity c SET provider_metrics=c.provider_metrics || '$json'::jsonb, provider_paused=c.provider_paused OR EXISTS (SELECT 1 FROM jsonb_each('$json'::jsonb) reading WHERE (value->>'sampled_at')::timestamptz > now()-interval '2 days' AND (value->>'used')::numeric >= (value->>'limit')::numeric * 0.9) WHERE singleton RETURNING provider_metrics,warn_percent,provider_paused;"
    foreach ($metric in $state.provider_metrics.PSObject.Properties) {
      if ($metric.Value.used -ge ($metric.Value.limit * $state.warn_percent / 100)) {
        Write-Warning "Capacity threshold reached for $($metric.Name): $($metric.Value.used) / $($metric.Value.limit)"
      }
    }
    if ($state.provider_paused) { Write-Warning 'New provisioning is paused. Review provider usage before resuming.' }
  }
} finally {
  $secure.Dispose()
  $authHeaders = $null
}
