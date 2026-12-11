# Cloudflare migration

Status: preparation branch only. Do not change the production domain until the Worker preview passes the checks below.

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
