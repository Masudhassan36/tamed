# Cloudflare migration

## Cover, annotations and writer accounts

See `writer-accounts.md` for the account backend activation required by this release. Public reading, cover pages, font/warm-paper settings and guest notes work independently of that step. Cloudflare uses the same branch/build commands; writer login cannot be enabled by changing Cloudflare settings alone.

The account API is tested with isolated Google-service fixtures, including owner-only unpublished work/ratings/downloads and bounded library pages. It has not been activated in the shared production Apps Script by the agent. Do not treat a passing offline test as proof of live email delivery or Google write permissions.

## Reader integration — 13 December 2026

The current main reader release is merged into this branch. All 277 published works, Issues 8 and 9, manuscript illustrations, and the existing static homepage remain present. Reader mode, settings, bookmarks and confirmed section links ship as static HTML and client JavaScript; they do not add the Next runtime to the API Worker.

The integration retains the committed JSON upload protocol. The unfinished local raw `tamed-part-v1` experiment is not included. No Google Apps Script deployment is changed by this release.

`npm run build:cloudflare` now checks client -> compiled Worker -> actual repository Apps Script using in-memory Google services. Small and 20 MB uploads pass on both transports, with exact manuscript/cover bytes, incomplete-upload rejection, retry-safe completion, one submission row and one writer-count increment. Export checks require every published article to contain the reader and every public asset to remain byte-identical.

The existing preview's live registry and upload connection were checked using nonexistent identities/sessions. Both a 64-byte and 3 MB upload reached Apps Script and returned the expected session-expired response. This creates no live record and does **not** verify a successful authenticated write or prove the free CPU budget at peak load.

After the Git push, keep the dashboard on `codex/cloudflare-migration`, `npm run build:cloudflare`, and `npx wrangler deploy`. Wait for the new integration commit to show Ready, then open the workers.dev preview. Before custom-domain cutover, make one controlled submission with an authorized test writer and verify its manuscript, cover, row and writer count in Google Drive/Sheets. Check Metrics for CPU-limit errors, especially during a maximum-size submission. Existing Vercel service and production DNS remain available for rollback.

No browser/dashboard automation is required. Run `node scripts/verify-live-submission.cjs https://tamed.bcwoinfo.workers.dev` for the safe backend-connectivity probe. It does not perform a real submission.

Historical baseline at the start of the migration: preview deployed at https://tamed.bcwoinfo.workers.dev, version `65e1f2ed-9ae3-4baa-b100-7801e203694a`, from commit `7573809`. Production remained on Vercel. That OpenNext version exceeded the free CPU allowance; later native-Worker builds must be checked separately before DNS cutover.

## Preview verification (12 December 2026, Bangladesh time)

- Cloudflare build passed handler tests, targeted lint, Next.js type checks, generation of 308 pages, OpenNext bundling, and deployment.
- `GOOGLE_SCRIPT_URL` was saved in the production runtime as an encrypted secret, copied from the existing local configuration. Its value is never committed.
- Workers Builds now selects `codex/cloudflare-migration`, Node 22, build command `npm run build:cloudflare`, and deploy command `npm run deploy:cloudflare`.
- All 23 sampled page routes (navigation, all 11 categories, and English/Bengali articles) returned 200. All 299 linked image/font/script/style assets returned 200. The nonexistent-page check returned 404. `/sitemap.xml` returns 404 on both hosts. Cloudflare supplies a managed `/robots.txt` response (200); the existing Vercel site returns 404 for that path.
- Browser checks confirmed date display, Featured rotation, journal search, author filtering/ranking, article reading, the submission form's invalid-writer response, live likes count, and comment form.
- Both verification APIs reached the real Apps Script endpoint and correctly rejected a nonexistent ID/email. Read-only likes and comments returned 200 with `private, no-store` headers.
- 64-byte and full 3,000,000-byte multipart upload chunks reached the real backend and correctly returned 409 for random nonexistent upload sessions. No sessions or real submissions were created. These checks verify multipart/base64 forwarding and backend rejection, not successful storage of a real manuscript.
- The isolated handler tests additionally passed full 20 MB combined attachment transfer, byte equality, retry, completion, cookie flags, CSRF, and backend failures using a mock backend. A successful real submission and authenticated live like/comment write remain untested.
- Cloudflare aggregate metrics showed no invocation errors, median CPU about 4.74 ms, P90 18.3 ms, and P99/P999 180 ms. This exceeds the Workers Free 10 ms per-request allowance. Occasional overages can succeed due to platform flexibility; this is not evidence the Free plan is safe for production. Workers Paid or a separately verified architecture change is needed before cutover.
- Persistent invocation logging remains disabled. An attempt to enable it was rejected by automatic approval review because it can retain request metadata; no diagnostic setting was changed.
- The registrar is Namecheap and is not signed in in the selected Chrome profile. `tamed.online` has not been added as a Cloudflare zone, and no TAMED DNS/custom-domain records were changed. Existing Vercel deployment remains available.

The `tamed` Worker uses OpenNext with a read-only static-assets cache for the published journal. No R2, D1, or Durable Object is needed. API routes remain dynamic and retain the existing Apps Script integration, validation, chunked uploads, retries, and reader-session cookie. `GOOGLE_SCRIPT_URL` must be configured as a Worker secret using the exact existing production value; never commit it or put it in `NEXT_PUBLIC_` variables.

Build with `npm run build:cloudflare` and deploy with `npm run deploy:cloudflare`. Workers Builds should use Node 22, repository root, and `NEXT_PUBLIC_SITE_URL=https://www.tamed.online` as a build variable. During review, build the migration branch; use `main` after merging. The adapter requires Next.js >=16.4.5, so both Next.js and its ESLint configuration are pinned to 16.4.5. This upgrade must be verified before release.

## Required verification

- Home, search, archive, authors, categories, English and Bengali articles, and image/font assets render correctly, including the live date and Featured rotation.
- Writer verification and BCWO verification preserve their response shapes and existing production backend.
- A local test backend exercises beginUpload, uploadPart and finishUpload with both small attachments and the 20 MB combined limit, including a full 3 MB chunk, resumed retries, invalid IDs, and backend error replies. These tests must never create real journal submissions.
- Likes and comments preserve no-store responses, session cookies, authorization, CSRF checks, and writer-facing errors. Test writes only against the local test backend.
- Read-only checks against production Apps Script confirm the Worker can reach the existing service. A real manuscript submission remains unverified unless explicitly tested with approved disposable data.
- Measure request CPU on the Cloudflare preview, especially multipart decoding and base64 conversion. Workers Free has a 10 ms CPU allowance; do not assume the Next.js API workload fits. Workers Paid has a $5/month minimum and must not be enabled without the user's approval.

The current authoritative nameservers for `tamed.online` are Namecheap's `dns1.registrar-servers.com` and `dns2.registrar-servers.com`. The current `www` CNAME is `5341838d2762d9f7.vercel-dns-017.com`. Record all DNS values before cutover and preserve mail/verification records. Keep the previous Vercel deployment available for rollback.

The migration branch disables automatic Vercel deployments so it can be pushed for Cloudflare testing without creating a Vercel preview. Merging this configuration also disables future Vercel production builds; do that only when the Cloudflare release is ready. Removing `git.deploymentEnabled: false` resumes Vercel Git deployments.
