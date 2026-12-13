# Writer accounts and reader upgrade

The Cloudflare release adds a cover-only opening page, font selection, warm paper, fullscreen focus, coloured highlights, notes, a private reading library, `/login`, and `/account`. Public reading continues without an account. Guest passages stay on the current device; signed-in passages are stored per verified participant. Earlier local bookmarks remain available in Contents.

## Required backend step before login works

Cloudflare cannot update a Google Apps Script deployment. The existing submission endpoint must gain the account actions. Until that step, sign-in returns a setup/unavailable message; existing submissions and public reading continue using their established protocol.

1. Run `npm run build:cloudflare`. The ready-to-copy combined backend is generated at `.cloudflare/tamed-accounts-backend.gs`. It contains the current submission code plus `apps-script/tamed-accounts.gs`; credentials are not embedded in this file.
2. Open the Google Apps Script project that owns the **TAMED** endpoint used by Cloudflare's `GOOGLE_SCRIPT_URL`. Verify the deployment URL/ID against that runtime secret. This shared project has also hosted BCWO deployments; do not select the BCWO final-round or registration deployment.
3. Preserve unrelated project files. Update the TAMED submission code from `apps-script/tamed-submission.gs` and add `apps-script/tamed-accounts.gs` as a separate script file, or use the combined file in place of those two files. Do not include both approaches together, which would duplicate declarations.
4. Run `installTamedAccounts` once as the project owner and approve its Sheets/Drive/email permissions. It creates only the account storage tabs and account signing secret, checks the remaining MailApp quota, and sends no test email.
5. Use **Deploy → Manage deployments → the verified TAMED deployment → Edit → New version → Deploy**. Update the existing deployment so the URL stays the same. Keep its existing execute-as-owner/public web-app access settings. Leave other deployments on their existing versions.
6. In Cloudflare, wait for the new branch commit to show Ready. Open the preview's `/login`. Sign in using a controlled authorized participant's ID and registered email, then the six-digit emailed code. Verify their profile, a saved highlight/note, sign-out, and an authenticated submission before changing production DNS.

No paid identity provider, Cloudflare D1, or new public sharing of manuscripts is required. MailApp uses the existing Google account's email quota; login requests are limited per mailbox and globally, codes last five minutes with five attempts, and remaining daily quota is checked before sending. Sessions last up to 30 days and are stored hashed, revocable, and rechecked against the active-writer register.

## Private data and editorial operations

- `TAMED Writer Ownership`: Submission ID, Registration ID, Verification email. New submissions record this link automatically. Explicit links take precedence over contact-email matches. For unlinked older records, the verified mailbox can see submissions whose editorial contact email exactly matches it. When those emails differ, an editor must add an explicit ownership row after verifying identity. Never associate private work by matching a pen name.
- `TAMED Writer Ratings`: Submission ID and editorial rating (`2`, `2+`, `3`, `3+`, `4`, `4+`, `5`, `5+`). Add existing unpublished ratings here; the inspected Submissions sheet has no rating column. The owner profile also uses existing repository ratings when available. Missing values display **Not rated yet**. Published ratings continue to follow the public journal.
- `TAMED Reading Library`: Per-owner saved annotations. Tokens and notes are never stored in public static assets. Users can save up to 500 passages; response pages are bounded so large libraries do not force heavy JSON processing in the free Worker.
- `TAMED Writer Activity`: New like/comment events. Existing comments and current like totals are included; old individual like timestamps cannot be reconstructed. Notifications are shown in-app and do not send unsolicited emails.
- `TAMED Account Sessions`: HMAC-hashed tokens and account identity. The browser receives only a Secure/HttpOnly/SameSite cookie. Profile APIs are private/no-store. Manuscript downloads authenticate ownership in Apps Script and stream through the Worker; Drive files are not made public.

Rankings use the same function as the public Authors directory and apply to published bylines. Anonymous work has no public author rank. Unpublished writing does not alter the public ranking.

## Verification

`npm run build:cloudflare` runs existing submission regressions and `scripts/verify-accounts.cjs`: code expiry/replay/brute-force limits, cookie flags, session revocation, inactive registrations, two-account ownership separation, private ratings, manuscript-download authorization, annotation isolation, notifications, ranking and cover-only markup. Google services and email are simulated; these tests do not create real accounts, emails, files or rows.

The export check preserves every published work and public asset and bounds browser JavaScript to detect an accidental full-manuscript import. The article-data module is server-only; client date formatting is separate. Browser tabs are not used for this task. Real touch selection, native fullscreen behavior and actual email delivery remain manual device checks.
