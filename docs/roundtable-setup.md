# TAMED editorial update — pending submissions and Thursday issues

## Editorial workflow

The editor inbox contains pending submissions only. Published, rejected and already scheduled pieces are filtered out before pagination. A captured editor rating above 6 (7–10) automatically schedules a complete, consented manuscript for the upcoming Thursday issue. Community averages, editor averages and vote counts do not affect that qualification. A new editor-desk assessment of 7–10 saves as a schedule decision even if an older client requests a hold or rejection; publication text and cover must be ready. Existing incomplete editorial copies remain visibly flagged for preparation, and rejected/withdrawn work is not revived. Maintenance recovers older complete qualifying copies in small batches. Later votes and retries do not move the stored release date.

Editors see the original writer name, registration ID(s) proved by ownership links or exact registration email, publication byline, existing votes, blue/green badge counts and all private peer/editor feedback. IDs are never guessed from names. Editor-only details are not included in the anonymous reader endpoints.

An editor may provide an immutable whole-number score from 1 to 10, feedback, both, or neither. Skipping an assessment never creates a vote or badge endorsement. Self-rating remains blocked. Feedback is sent privately to the author; public display requires explicit consent. Earlier ratings and their captured roles/weights remain unchanged.

The actions are:

- **Publish in issue X:** queue publication at the next Thursday noon Bangladesh time (06:00 UTC). This never publishes immediately, even if a stale client sends the old publish action. The writer receives an in-app notification with title, numbered issue and date.
- **Keep pending for next issue:** defer the editorial decision. The piece does not qualify for automatic publication. Existing anonymous peer review can continue for writer-submitted review copies.
- **Reject submission:** retain the original privately and remove the piece from the pending inbox.

Only scheduled pieces release on Thursday. An individual editor score of 7–10 creates that schedule automatically; explicit publication without a rating remains available. Release dates and issue numbers are stored in D1, continuing after the archive's last issue. Save leases prevent two simultaneous editor decisions from overwriting one another. Existing valid Thursday approvals are backfilled into the release calendar. Released pieces join the homepage's current issue, archive and issue filters, journal search and genre listings from the public catalogue; source IDs prevent duplicates with already imported archive manuscripts.

## Writer notifications

Publishing a poll or announcement adds a stable in-app notification for every signed-in TAMED account, including readers without a linked BCWO registration and accounts that join later. Entries come directly from the publication records, so failed publications create no notification and refreshing or voting does not duplicate one. Each account retains its own read state. Notification links open the exact poll/announcement in the account bulletin; readers can view posts while voting remains restricted to registered writers. Open account pages refresh notifications every minute and when focused. No email or browser-push delivery is added.

Feedback and comments support up to 40,000 characters, including Bengali text. Replies use the same allowance. Writers can reply from ratings/feedback on their writing desk or from Notifications; public readers can reply below published feedback and comments. Each conversation supports replies to individual replies and sends in-app notifications to its participants. Reader accounts do not need a BCWO registration to join public conversations or receive replies.

Private feedback threads are restricted to the writer and original reviewer, with anonymous Writer/Reviewer labels. Publication alone does not make an unshared conversation public. Removing original feedback/comments hides their conversations; individual replies appear in TAMED Discussions as `comment:reply:` records and can be removed there without changing ratings. Reply storage is additive in D1 and requires no shared Apps Script deployment.

Scheduling, peer feedback, editor feedback, archive feedback and new article comments generate private in-app notifications. A writer is linked to a source only after the private registration backend proves ownership, or through the existing authenticated submission ownership. Original-source writers who have not opened TAMED yet see their notifications when they later claim their desk.

Private peer responses do not reveal reviewer IDs in author notifications. The editor can inspect identities in the protected desk. Profiles refresh notifications while open. A deletion from TAMED Discussions also removes the corresponding notification and feedback text while retaining its immutable rating.

## Shared Apps Script — install an add-on, not a replacement Code.gs

This project also serves Season 1. Preserve its Code.gs, SeasonOneFinal.gs/FinalRound.gs, certificates, properties, triggers and other files.

1. Add a new Apps Script file named **TAMED_Editorial_Update** and paste `apps-script/tamed-editorial-update.gs` into it.
2. At the beginning of the EXISTING `doPost(e)` function, add:

```javascript
const editorialResponse = tamedEditorialDispatch(e);
if (editorialResponse !== null) return editorialResponse;
```

If a tamedEditorialDispatch hook is already present, do not add it twice. Keep every existing line and route after those two lines, especially `final_access` and `final_submit`. Do not create a second doPost function.

3. Save. Update the existing TAMED web-app deployment using **Deploy → Manage deployments → Edit → New version → Deploy**, keeping its URL and access settings.

No worksheet installer or new bridge secret is needed for this add-on. The private editorial API reports editorProtocol 2 after installation. The module defines no doGet, doPost, CONFIG or mail-sending function. It handles only its explicitly named editor actions; all other actions pass through unchanged.

The generated `.cloudflare/tamed-accounts-backend.gs` is an internal combined build for a standalone TAMED install. Do not replace a shared live Code.gs with it. Use the additive file and hook above.

## Worksheet audit

All 16 existing worksheets have a current dependency. Six internal tabs (Sync Index, Writer Ratings, Writer Activity, Writer Ownership, Reading Library and Account Sessions) were hidden through the connected Sheets API, with visibility verified by metadata readback. No worksheet or data was deleted:

| Worksheet | Current dependency |
| --- | --- |
| Submissions | Original files, author ownership, editorial statuses and Season 1 source matching |
| Authorized Writers | Writer/editor authentication and Season 1 eligibility |
| Season 1 Published Pieces | Final-round owned-piece lookup and original rating format |
| Season 1 Finalists | Official finalist identity lookup |
| Season 1 Final Round | Selected pieces, receipts and finalist feedback |
| TAMED Account Sessions | Apps Script bridge and private file/account access |
| TAMED Writer Ownership | ID/email proof linking original submissions |
| TAMED Reading Library | Older saved-passage compatibility and restoration |
| TAMED Writer Activity | Earlier writer notifications and legacy engagement |
| TAMED Writer Ratings | Older private editorial rating fallback |
| Verified Likes | Existing registered-reader likes |
| Comments | Existing legacy comments and deletion propagation |
| TAMED Rating Ledger | Immutable ballot export, by whom and role/weight at casting |
| TAMED Rating Totals | Per-piece editorial/community means, counts and points |
| TAMED Discussions | Feedback/comment records and owner-controlled text removal |
| TAMED Sync Index | Stable sync acknowledgements and permanent deletion markers |

Empty-looking compatibility tabs are still referenced; deleting them would break or recreate legacy storage. This update adds no Google worksheets. New D1 tables are additive and initialise automatically.

## Preserved behavior

Both seasons retain writer access. Untamed votes have double weight in community averages and totals but represent one person. Author rank remains based on total points; averages remain informational. Original editorial scores keep the exact 3→5, 3+→6, 4→7, 4+→8, 5→9, 5+→10 conversion. Originals in Drive and every published archive manuscript are preserved. Posters, the refined-signature certificates and certificate verification remain available.

## Verification

The full build tests actual SQLite, the actual Apps Script account/editor code with local Google-service fixtures, and an unchanged copy of the real Season 1 final-round function. Cases cover pending-only lists, author IDs and reviewer privacy, all optional-assessment combinations, Thursday-only numbered issues, holds, rejection, save contention, writer notifications and cross-account isolation, worksheet deletion tombstones, uploads and accounts, certificate/poster access, finalist access/selection/feedback/receipt retries and unchanged rating formats. No test creates live votes, selections, posts or emails.

Static-export checks preserve every archive reader and all public assets byte for byte. All browser and deployment checks can be performed without opening tabs.
