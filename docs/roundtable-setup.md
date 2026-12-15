# TAMED: editor publishing and writer collections

## Current publication policy

Editors control publication. There is no automatic minimum number of community or editor ratings. **My TAMED → Editor desk** offers:

- **Approve for Thursday:** publish at the next Thursday noon in Bangladesh (06:00 UTC). Approvals after that week's cutoff wait for the following Thursday.
- **Publish now:** explicit immediate publication.
- **Reject submission:** keep the original private and remove the piece from public collections.

The inbox lists all original spreadsheet submissions with pagination, including submissions whose authors have not opened a TAMED account. Published archive entries link to the existing article. Editors can download originals and prepare a checked public text and cover. The writer's original byline preference controls anonymity. Originals are preserved. Imported legacy originals are not placed in anonymous peer-review queues; writer-submitted anonymous copies retain their existing review flow.

Editors must use an active Authorized Writers row whose ID is `ED-` followed by six digits. Both ID and email are verified. Same-email writer/editor linking preserves the primary writer identity and private library. An inactive or removed editor row revokes access on the next private editor action.

Each decision is audited in D1. A spreadsheet status failure does not undo a completed, audited publication decision. A later retry is safe. Verified source ownership from the private backend allows a writer to claim an editor-prepared piece when opening their profile; public pen names never establish ownership.

## Ratings and badge display

One immutable 1–10 rating per participant per piece; no self-rating. Editorial and community channels remain separate. Untamed ballots have double weight in community averages and totals, but represent one person. Author rank remains the sum of points; averages are informational. Historical records and the exact 3→5, 3+→6, 4→7, 4+→8, 5→9, 5+→10 mapping are preserved.

Previews show editorial + community average (for example `8+7.8`). Blue and green triangle groups show actual editor and Untamed voter counts; a neutral dot shows other community writers. Triangle runs are capped at five for readability while the number retains the full count. Legacy editorial baselines do not invent named editor votes.

## Feedback and spreadsheet records

Site feedback requires an active registered writer/editor account. Google reader accounts and guests can read site feedback but cannot post it. Article comments retain the existing signed-in reader access. New rating feedback is public only with explicit publish-with-name consent; previous private reviews remain private.

The Worker mirrors records through signed, expiring, single-use service assertions into these private worksheets:

- **TAMED Rating Ledger:** one row per ballot, with piece, title, registration ID, email, name, role at casting, score, weight and date. Original editorial baselines identify the reviewer as not recorded.
- **TAMED Rating Totals:** editorial mean, weighted community mean, editor/Untamed/other voter counts and total points for each piece.
- **TAMED Discussions:** new comments, site feedback and rating feedback; the Shared publicly column distinguishes private review text.
- **TAMED Sync Index:** stable record IDs and permanent deletion markers. Keep this worksheet intact.

Delete a comment/feedback row from **TAMED Discussions** to remove that text from TAMED. The next successful sync clears the site record and records a tombstone so later retries cannot recreate it. Removing feedback does not erase its rating. Existing legacy comments remain managed in the original **Comments** worksheet; their public list reads that sheet directly.

Records sync after writes, on discussion reads after a one-minute cooldown, and during five-minute maintenance. **Editor desk → Sync spreadsheet records** performs a bounded backfill. Repeated clicks are safe. Large backfills continue on subsequent maintenance runs. During an Apps Script outage, D1 retains pending records for retry; sheet deletion propagation waits for reconnection. Do not remove the Sync Index or use the immutable rating ledger as a discussion deletion control.

## Posters and Untamed certificates

**My TAMED → Posters & certificates** offers PNG and self-contained SVG posters for the writer's own published pieces. Covers, bylines, current editorial/community scores, voter counts and current badge are rendered as a dated snapshot. Another account cannot download private writer artwork through that endpoint.

Current top-10% writers can download a signed Untamed certificate. The founder's supplied signature is embedded. Recognition records are immutable snapshots of the verified name, rank and points on the issue date. A public `/certificate?id=...` verification page exposes the certificate name, rank and issue date, never email or registration ID. Future ranking changes do not rewrite an issued recognition record.

The site credits **MD. MAHEDI HASAN ONU** as founder and developer on About and in the footer.

## Required Apps Script update

The Cloudflare database and OAuth settings already exist; no replacement database or new bridge secret is needed. New D1 tables are additive and initialise automatically.

1. Build with `node scripts/build-cloudflare.cjs --api-only` or the full Cloudflare build. The combined Apps Script is `.cloudflare/tamed-accounts-backend.gs`.
2. In the existing **TAMED** Apps Script project, replace `Code.gs` with the combined file. Keep existing Script Properties, including `TAMED_BRIDGE_SECRET`, and preserve all Sheets/Drive content. Do not add both the combined and separate source copies.
3. Save and run `installTamedAccounts` once. This creates missing worksheets and sends no emails.
4. **Deploy → Manage deployments → select the existing TAMED web-app deployment → Edit → New version → Deploy.** Keep its URL and access settings. Do not update a BCWO deployment sharing the project.
5. The deployment's `?action=accountHealth` should report `bridgeProtocol:2`, `editorProtocol:1` and `sheetSyncProtocol:1`.
6. Sign in with an authorised editor ID and use **Editor desk → Sync spreadsheet records** to start the backfill.

Until this deployment is updated, editor inbox and spreadsheet operations report that setup is needed; private access is never bypassed. The older email-only backend also cannot resolve multiple registration IDs sharing an email. The combined update resolves that earlier account-specific issue.

## Verification

`npm run build:cloudflare` exercises actual Apps Script with local Google-service fixtures and actual SQLite. Checks cover editor-only inbox and file access, zero-vote scheduled/immediate publication, rejection, audited decisions, private ownership claims, signed spreadsheet sync, deletion tombstones and retries, registered-only suggestions, certificate eligibility, poster ownership, exact historical ratings, upload byte integrity and all existing account/library boundaries. No live votes, fake public posts or emails are created for tests.

The static-export verifier checks all 277 article readers and every public asset byte for byte. New routes include `/feedback` and `/certificate`. No browser tabs are required for build or terminal verification.
