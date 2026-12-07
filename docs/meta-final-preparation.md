# Existing TeamInbox Meta preparation

Scope: existing app `1467780618084445`, WABA `1704049324755720`, phone `1489677727560955`. Do not register another sender, publish the Meta app, enable outbound, enable Twilio, or add billing.

## Public pages

Routes: `/privacy`, `/terms`, `/data-deletion`, `/business`.

The operator confirmed these public details on 7 December 2026. All four pages display the same shared contact block:

- Hatim Maula, sole proprietor trading as TeamInbox
- Registered enterprise name: TEAMINBOX
- Udyam Registration: UDYAM-TN-02-0532778
- Support/privacy/deletion email: hatimmaula@gmail.com
- Public business location: Chennai, Tamil Nadu, India

Do not publish a residential street address, personal phone number, PAN or Aadhaar. Do not infer an address from Meta or other account data. Any requirement for a complete address must be flagged for the operator's approval before publication.

Public identity details are included in source with explicit operator authorization; no new environment configuration is needed. Verify operational disclosures against current hosted provider settings; source inspection cannot establish runtime flags or database contents. Keep `NEXT_PUBLIC_TEAMINBOX_SIMULATION=true` and rebuild with that existing mode. No database migration, seed, credential rotation or data reset is needed for these pages.

Deploy only the existing Render service on its existing free plan. Verify all four URLs anonymously return 200 and show the confirmed identity/contact. Then populate only these Meta Basic settings:

- Privacy Policy URL: `https://teaminbox.onrender.com/privacy`
- Terms of Service URL: `https://teaminbox.onrender.com/terms`
- User data deletion: select **Data deletion instructions URL**, then `https://teaminbox.onrender.com/data-deletion`
- Public business/contact page: `https://teaminbox.onrender.com/business`

Do not publish the Meta app. Do not claim verification clearance.

## Existing private token

The Windows DPAPI file is not a repository secret and cannot be decrypted on this Linux workspace. Do not upload it or paste it into chat. Locate the existing verification-token DPAPI file under the original Windows user's private TeamInbox configuration. Do not select `hosted-cli-token.dpapi`: that is a management credential, not the verification token. Do not guess a filename or generate a replacement.

From PowerShell 7 as the encrypting user:

```powershell
pwsh -NoProfile -File scripts/copy-meta-verify-token.ps1 -TokenPath 'C:\full\private\path\to\existing-verification-token.dpapi'
```

This checks the ACL, decrypts locally, writes only to the clipboard and clears it after 60 seconds if unchanged. Keep Windows clipboard history and cross-device clipboard sync off; this helper cannot guarantee that other local applications or clipboard managers cannot read the clipboard. Do not run under a transcript or screen recording. The helper intentionally refuses broad file ACLs instead of changing them automatically.

## Webhook verification

The existing GET callback is independent of sender registration: it checks `hub.mode=subscribe`, the challenge, and the exact decrypted workspace token. In simulation mode it additionally requires backend stores and an existing workspace approval whose phone/WABA exactly match. Preserve those gates. The POST callback verifies the raw-body Meta signature and preserves workspace matching; preview processing stops before auto-reply/automation dispatch.

Do not use a global token bypass. Do not remove approval checks or mark a workspace approved just to satisfy Meta. Do not use the config save endpoint as a verification-only shortcut: it can subscribe the WABA to the app.

Once the existing approved workspace, encrypted token and backend secrets have been confirmed privately, paste the existing token into the existing app's webhook Verify token field and use **Verify and save** with `https://teaminbox.onrender.com/api/whatsapp/webhook`. Do not enable subscriptions or send test messages as part of this verification-only step. If Meta requires clearance, stop.

Backend checks must not print secrets: confirm the existing service-role key and encryption key are available; preserve `META_APP_SECRET` and all encrypted credentials. Record counts for the four existing workspaces, conversations and audit records before and after any hosted work. Do not export private records to public logs. Do not run fixtures, reset commands or migrations against the hosted database.

Validate with a synthetic isolated test database or mocked tests: invalid/missing verification tokens fail; exact approved token returns only the challenge; invalid POST signature fails; unapproved/cross-tenant data fails; no outbound provider request occurs. Never test by sending WhatsApp messages.

## Remaining account requirements

Business verification remains in review and WhatsApp Manager reports Account Restricted. After approval, recheck the actual legal details and account-health error payloads (141010/131000); do not infer clearance from a Connected test phone or Approved messaging-account summary. Publishing is a separate later decision and remains out of scope.
