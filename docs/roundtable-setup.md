# TAMED Roundtable: activation instructions

This release was built without browser tabs or browser automation. The assistant has not created Google credentials, a live D1 database, changed Apps Script deployments, moved DNS, or deployed this release. Complete these manual steps before activating it. Existing Sheets submissions, originals in Drive, archive pages, comments and likes are retained.

## Current rules

- Registered writers can sign in with their exact registration ID and registration email, as requested by the site owner. This is knowledge-based access: it does not prove control of the email inbox, and anyone who knows both values can access that account. Attempts are rate limited by address and credential pair; it sends no codes. Google remains available and verifies Gmail/Workspace ownership. A Google identity with the same registration email reuses the same account and private library, including an account created with ID/email first.
- Readers can like, comment, highlight, bookmark and save notes. Active registered participants can submit and review. One registered identity cannot be claimed by two accounts. A Google reader can enter a registration ID in My TAMED to disambiguate an email shared across multiple registrations (requires the updated account backend). The Submit navbar item has been removed; submission is in the profile.
- A registration-service outage no longer blocks verified Google readers from opening accounts. The profile shows a connection notice and retry/link control. Private review/submission APIs still require a successful current registration check; reader fallback never grants those permissions.
- Submissions start in **My TAMED → Submit a piece**. TXT (UTF-8) and DOCX only; manuscripts under 10 MB, original manuscript plus cover under 20 MB, converted text 30–150,000 characters. Original files use the established resumable Drive upload. The author checks a text-only anonymous preview and explicitly consents to peer review. The public cover is a compressed copy; the original cover remains in Drive. Document images, metadata, comments, hidden/deleted runs, hyperlinks and complex formatting are not published. Unusual DOCX layouts may need a cleaned TXT export.
- Reviewers receive no author name, pen name, registration ID, original filename, original download link or cover. Review routes require a current assignment and active BCWO eligibility. Automatic checks reject the writer's known identifying strings and email addresses; authors must also inspect acknowledgements and contextual clues. Recognition of prose or screenshots cannot be prevented.
- Both Season 1 and Season 2 active registrations have identical writer privileges. Active Authorized Writers IDs matching `ED-` followed by exactly six digits (case insensitive) identify editors; both ID and email must match the sheet. Editors can submit and review. An existing active writer can sign in with an editor ID matching the same email; the verified editor link preserves the original writer identity and private library. This same-email editor link requires the version-two ID-aware Apps Script bridge in the combined backend file; the old deployed email-only bridge cannot select between two registrations. Both registrations are rechecked for private writer actions; removing the editor row revokes editor powers without changing old ballots. Add them manually in column A (ID), D (name), E (email), F (`Active`); season/type can be blank. A claimed role or ID prefix without a matching active row grants no access. Neither the ID prefix nor blank historical season/type columns excludes a registered writer.
- Each registered writer has up to five active anonymous assignments. New submissions fill free slots for existing accounts; desk/profile visits also refill lazily. The visible desk checks every minute while open, rotates after 15 minutes, and offers **Load a new mix** to everyone. There is no total review limit. Self, reviewed and declared-conflict pieces are excluded; reciprocal assignments are allowed so small pools can participate. The server keeps assignment IDs when rotating, so an already-open review can still be submitted.
- Ratings are immutable integers 1–10, with one ballot per participant per piece. An identical retry is safe; a changed vote is rejected. Every distinct person counts as **one** toward publication.
- Qualifying writing is released on **Thursdays at noon Bangladesh time (06:00 UTC)**. A piece needs either five distinct community writers, regardless of scores, or two distinct editors each giving **6 or higher**. A single editor never qualifies it. Votes after the weekly cutoff wait until the next Thursday. Scheduled maintenance also catches up a missed release; it does not publish newly qualified work early. All qualifying pieces publish in the same batch, without a five-piece cap. Previously published writing stays published.
- The Untamed is the top `ceil(ranked writers / 10)`, shown by a **green triangle**; editors have a **blue triangle**. Badge holders' votes have weight two, captured when the vote is cast; others have weight one. A badge change does not rewrite earlier ballots. Double weight affects total points and the displayed average, never the distinct-reviewer publication threshold.
- Author rank uses the **sum of preserved historical ratings and weighted community ratings across published writing**, highest total first, then stable writer key. The author average is informational and has no effect on rank. Editorial ratings and community ratings are displayed separately on every piece; an editorial rating remains visible when community votes arrive. Original records remain unchanged. The owner’s exact migration scale is `3 → 5, 3+ → 6, 4 → 7, 4+ → 8, 5 → 9, 5+ → 10`. Each mapped historical rating contributes once to total points and average, is called an **editorial rating**, separately from writers’ **community ratings**, and does not count toward the five-person publication requirement. Build metadata restores this baseline automatically without manual reseeding. Unrated authors stay unranked. Top-rated piece lists also use total points, with averages displayed for reference. There are no public plus-rating labels.
- The editorial average combines mapped editorial scores and new editor votes, with equal weight. The community average uses writer ballots only, doubling green-triangle votes. Editor ballots have weight one and never count toward the five-community-writer threshold. Roles are recorded at casting time; later role changes never relabel earlier ballots. Author totals include both channels. Author-only graphs count people, not vote weights. Feedback stays anonymous; public feedback needs reviewer consent, an Untamed vote weight and explicit editor approval.
- The archive-rating table and indexes are created additively by the Worker on first use. Existing accounts, pieces, reviews, original files and saved notes are retained. No repeat initialization or reseeding is needed for this update.
- Pen names can change once per 21 days. Registered names come from BCWO and cannot be edited through the profile. Previously published bylines remain snapshots. Internal ownership never depends on pen-name matching.

Publication still depends on enough distinct eligible writers. Loading more writing does not permit self-votes or repeat votes.

## 1. Google setup — you do this

In Google Cloud Console, choose/create the TAMED project, configure the Google Auth Platform branding/audience, and create a **Web application OAuth client** for Sign in with Google. Request only basic identity (name/email); no Drive or Gmail account access.

Add each exact **Authorized JavaScript origin** where you will use TAMED, for example:

- `https://www.tamed.online`
- `https://tamed.online` if it serves the application
- `https://tamed.bcwoinfo.workers.dev` if this is still your preview URL

Use your actual Workers hostname if different. There is no redirect URI for this GIS popup button flow. Use a public production audience when ready; if Google is in testing mode, add your testing accounts. Copy the public client ID ending in `.apps.googleusercontent.com`. The client ID is not a secret. Never put a Google client secret in the site.

## 2. Cloudflare D1 setup — terminal commands you run

Use Node 24. Work in the repository root (the folder with `package.json`), not the `docs` folder. This release is prepared on branch `codex/tamed-roundtable`; keep the existing live branch selected until setup is complete.

```powershell
npm ci
npx wrangler login
npx wrangler d1 create tamed-community
```

Wrangler login may open your browser for you to authorize. The assistant will not do that. Alternatively use your own scoped Cloudflare API token through the documented Wrangler environment variable. Do not share tokens in chat.

Copy the database UUID from the create output, then run with your real values:

```powershell
npm run community:configure -- --database-id YOUR_D1_UUID --google-client-id YOUR_CLIENT_ID.apps.googleusercontent.com
npx wrangler d1 migrations apply tamed-community --remote
npm run build:cloudflare
npx wrangler d1 execute tamed-community --remote --file .cloudflare/seed-rankings.sql
```

The configure command edits only local `wrangler.jsonc`: binding `DB`, public Google client ID, `COMMUNITY_ENABLED=true`, and hourly maintenance. Apply the migration only to the new TAMED community database. The ranking seed contains public author names/scores only and preserves existing user links on repeat application. Rerun it after archive updates. Do not rerun a migration by pasting table-creation SQL over a populated database.

## 3. Shared Apps Script bridge — you do this

Generate one new random secret locally:

```powershell
node -e "console.log(require('node:crypto').randomBytes(32).toString('hex'))"
```

Keep the value private. Set the same value as:

1. **Cloudflare Worker Settings → Variables and Secrets → Secret** named `TAMED_BRIDGE_SECRET` (or run `npx wrangler secret put TAMED_BRIDGE_SECRET`).
2. **The verified TAMED Apps Script project → Project Settings → Script Properties** named `TAMED_BRIDGE_SECRET`.

Keep the existing Cloudflare `GOOGLE_SCRIPT_URL` secret and verify it points to the TAMED submission deployment. This shared project has also hosted BCWO endpoints: **do not update a BCWO registration or final-round deployment**.

After the build, `.cloudflare/tamed-accounts-backend.gs` is the combined backend. Replace the TAMED submission/account code with that combined file, or maintain the two source files separately. Do not include both combined and separate copies. Preserve unrelated project files and all spreadsheet/Drive content.

Run `installTamedAccounts` once to ensure the account sheets exist. It sends no emails. Then **Deploy → Manage deployments → verify the TAMED deployment ID against `GOOGLE_SCRIPT_URL` → Edit → New version → Deploy**. Updating that existing deployment keeps the URL. Preserve execute-as-owner and public web-app endpoint access. The bridge authenticates Worker assertions with a short expiry and single-use nonce; raw email claims are rejected. Once the bridge secret is configured, old email-code login actions are disabled.

## 4. Deploy after both sides are configured

For Git-integrated Cloudflare builds, include the configured `wrangler.jsonc` in `codex/tamed-roundtable` and push that configuration before selecting this branch in the Cloudflare dashboard. The client ID/database UUID are public configuration; the bridge secret must stay in runtime secrets. Use:

- Build: `npm run build:cloudflare`
- Deploy: `npx wrangler deploy`
- Root directory: leave empty for the repository root; do not type the placeholder “Repository root”.
- Build variable `NODE_VERSION`: `24`.

Or deploy yourself from this directory after setup:

```powershell
npm run deploy:cloudflare
```

The repository's default configuration leaves the community disabled until `community:configure` is run. Do not point production at this release before completing setup: Google sign-in and the profile submission form require the database and bridge. Do not remove the old production deployment or originals as part of activation.

## 5. Manual checks after deployment

You perform these in your own browser; no assistant browser tools are needed:

1. A nonregistered Google account signs in, likes/comments on an old and a new piece, and saves a note. It cannot submit or review.
2. A controlled active BCWO account signs in with its matching Google email. Its old submissions and saved library appear. Another account cannot fetch its private file, review or rating graph.
3. Submit one real controlled TXT and one DOCX through the profile. Check paragraph/poetry line breaks, Bengali text, the anonymous preview and the cover-first reader. Confirm one original upload and one review copy after retry.
4. Check assignment privacy, fonts, focus/fullscreen, warm paper, highlights and saved-note return links on your devices.
5. The automated test suite checks the four-to-five transition locally. Do not fabricate five live participants or live ratings merely to test it. Use a separate staging D1 database for a larger rehearsal.
6. Inspect Cloudflare CPU/query usage and Apps Script response times before increasing traffic. A compact native Worker and D1 are used, but free-tier CPU and database quotas are finite; production load/headroom has not been verified by the local tests.

## Editorial controls

There is no public admin endpoint. Staff with Cloudflare database access can prepare an auditable SQL change locally:

```powershell
npm run community:editor -- hold-piece PIECE_UUID
npm run community:editor -- restore-piece PIECE_UUID
npm run community:editor -- approve-feedback ASSIGNMENT_UUID
```

Each command writes `.cloudflare/editor-action.sql` only. Read it, then use the printed `wrangler d1 execute ... --file` command to apply it. Feedback approval checks prior consent and Untamed review weight. Holding a piece blocks its private/public reading and publication without deleting its original file or review records. The assistant has not run any of these changes against production.

## Local verification

`npm run build:cloudflare` runs archive/upload regressions, native Worker tests, and the Roundtable integration suite against real local SQLite plus isolated Google fixtures. It verifies signed Google claims, nonce replay, bridge signatures, ownership, five assignments, 1–10 voting, the five-writer or two-editor Thursday publication boundaries, immutable ballots, archive voting, total-score rankings, both season ID formats, graphs, reader engagement and pen-name cooldown. No real emails, Google accounts, submissions, remote database writes or browser tabs are used by those checks.

## Reading feed, paired scores and public feedback (December 2026)

Signed-in readers see Your feed before Featured and Top rated. Explicit genre interests and each reader's own visible reading, likes and saved-passage article references influence ordering; private note text is never used or returned. Editorial scores receive additional recommendation weight. Anonymous readers keep the public journal. Personal responses use private, no-store caching.

Previews show editorial + community mean (for example 8+7.8), plus distinct blue and green voter counts. Legacy editorial baselines retain their exact mapping without inventing reviewer identities. Full article views show community voter totals. Author ranks still use weighted total points and publication still follows the existing Thursday rules.

New rating feedback is public only when the writer explicitly selects the publish-with-name checkbox. Existing consent/approval flags are preserved. The public Feedback section orders editors first, Untamed writers second; ordinary Comments follow. Removal requests go to tamed@bcwo.org; no self-service deletion endpoint is added.

The /feedback page accepts public TAMED/BCWO suggestions from guests or signed-in readers. Signed-in posts use the account name; guest posts cannot claim verified badges. Same-origin checks, length limits and five posts per IP per hour apply. Contribution inquiries use tamed@bcwo.org. New tables are additive and initialise automatically.
