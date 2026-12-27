# Pajulahti production hosting proposal

**Recommendation for the pilot** — Run one always-on Node.js 24 service on Railway Pro in [Amsterdam](https://docs.railway.com/deployments/regions). Keep the guest guide, staff screens and API on one HTTPS origin. Mount a private volume at `/data` and send encrypted backups to a separate [Cloudflare R2 bucket restricted to the EU](https://developers.cloudflare.com/r2/reference/data-location/). Keep Vercel for reviews.

This assumes brief maintenance windows are acceptable. A [Railway service with a volume](https://docs.railway.com/volumes/reference) cannot run replicas and has a short interruption during redeploys. If uninterrupted releases or automatic failover are required, choose managed PostgreSQL, private object storage and a separately coordinated job runner before launch.

## What the app needs today

| Finding | Consequence for production |
| --- | --- |
| [Vercel](vercel.json) builds [the static demo](scripts/build-vercel.js) on `review`. The last four Vercel deployments checked were ready on that branch. [GitHub Pages](.github/workflows/pages.yml) publishes a demo from `main`. | Keep both on sample data. Release the full app separately from a reviewed commit. Include currently untracked modules such as `guideDocuments.js` and `contentApi.js` and their tests. |
| [Express](server.js) serves the Vite build, staff sessions, preview, publication and uploads. SQLite uses write-ahead logging (WAL). | Persist the entire `DATA_DIR`, including `guide.sqlite`, its sidecars and `uploads/`. Opening an empty directory currently creates sample content and a setup code. |
| [Surveys](surveys.js) check for due invitations on startup and every 30 seconds. [Queue startup](surveyQueue.js) marks interrupted sends as failed. | Keep exactly one active sender. Disable sleeping. Start restored copies with processing paused and mail credentials absent. |
| [Guide reads](guideDocuments.js) return both campuses. [The guest interface](src/main.jsx) offers both. The Content API alone is scoped to Pajulahti. | If only Pajulahti is cleared, enforce that scope in the server and interface. Check direct URLs, guide JSON, media and campus APIs as well as the picker. Preserve shared content. |

## Hosting choices

Indicative USD rates checked 27 December 2026. Compare the work required as well as the platform charge. Actual bills depend on traffic, storage, team settings and taxes.

| Option | Storage, jobs and recovery | Fit for Pajulahti |
| --- | --- | --- |
| **Railway Pro** | One service and volume. Keep SQLite, Sharp image processing and the timer. Explicitly schedule [volume backups](https://docs.railway.com/volumes/backups) and add off-site copies. | **First choice.** [\$20/month minimum credited toward usage](https://docs.railway.com/pricing/plans). Supports [outbound SMTP](https://docs.railway.com/networking/outbound-networking) for a later mail pilot. |
| **Render, Frankfurt** | Paid web service and [persistent disk](https://render.com/docs/disks). Keep the same app-level backup job. Render cautions against restoring custom databases from disk snapshots. | **Managed fallback.** Similar single-instance limits. [1 CPU and 2 GB cost \$25/month](https://render.com/articles/render-vs-aws-amplify-pricing-the-cost-of-an-always-on-worker) before disk, workspace and other charges. [Region options](https://render.com/docs/regions) |
| **Hetzner Cloud, Helsinki** | One [Finnish VM](https://docs.hetzner.com/cloud/general/locations/) with a private data path, service supervisor, TLS reverse proxy and off-site backups. [Server backups exclude attached volumes](https://docs.hetzner.com/cloud/servers/backups-snapshots/overview/). | Choose if Finnish server location matters and someone owns patching, firewall rules, monitoring and recovery. [Price the VM](https://www.hetzner.com/cloud/) with backups and operator time. |
| **Vercel Pro** | [Functions have temporary local storage](https://vercel.com/docs/functions/runtimes). Move SQL to a managed database with point-in-time recovery, uploads to private Blob with independent backups, and jobs to a durable scheduler. | **Larger migration.** [\$20/month platform fee](https://vercel.com/docs/plans/pro-plan) plus dependencies and usage. Test the 16 MB upload flow against [request limits](https://vercel.com/docs/functions/limitations). [Pro Cron](https://vercel.com/docs/cron-jobs/usage-and-pricing) runs at most once per minute per job. |
| **Cloudflare Workers** | Use [EU D1](https://developers.cloudflare.com/d1/configuration/data-location/), private R2, [scheduled jobs](https://developers.cloudflare.com/workers/configuration/cron-triggers/) and an image transformation service. Rework synchronous SQL and [explicit transactions](https://developers.cloudflare.com/d1/sql-api/sql-statements/). | **Larger migration.** [Workers Paid starts at \$5/month](https://developers.cloudflare.com/workers/platform/pricing/). [D1 Time Travel](https://developers.cloudflare.com/d1/reference/time-travel/) covers 30 days on Paid. Back up media and export data independently. Retest atomic edits, undo and queue claims. |

An illustrative average of 1 GB RAM, 0.1 vCPU, 5 GB of billable volume and backup storage, and 20 GB egress per month comes to \$13.75 of Railway usage, within the \$20 minimum. Add staging, [R2 storage and operations](https://developers.cloudflare.com/r2/pricing/), domain and mail costs as applicable. The local uploads directory was empty at inspection. Measure image traffic, storage and backup transfers with realistic photos before setting a budget.

## Implementation sequence

### 1. Make startup safe locally

Implemented locally. See the [rehearsal instructions](README.md#rehearse-pajulahti-hosting-locally) and [automated hosting checks](tests/hosting.test.js). The hosting provider, credentials and live data remain separate decisions.

- Add an explicit production mode. Validate the expected mount, environment marker, database identity and writable upload directory **before** creating files or running migrations. Require a deliberate, private first initialization. Refuse an empty, wrong, read-only or missing volume on normal starts.
- Add minimal health and readiness endpoints, graceful shutdown, and a switch to pause the survey queue before initialization. Drain active requests and sends on shutdown. Keep demo and development modes unavailable in production.
- Test missing storage, restart persistence, queue interruption and the Pajulahti scope with disposable data. Keep existing two-campus development and review builds working. Run [the existing CI checks](.github/workflows/review.yml) from a clean checkout that includes the new modules.

**Proceed when** a missing volume fails safely and a restart preserves exact draft and live content, versions, history, assistant snapshots, test uploads and the outbox.

### 2. Rehearse on private staging

- Build with `npm ci` and `npm run build` on a patched Node 24 release. Start with `npm start`. Exclude `data/`, `.codex/`, attachments, environment files, temporary files and local builds from the deployment context.
- Set `GUIDE_ENV=staging`, `HOST=0.0.0.0` and `DATA_DIR=/data`. Use the platform's `PORT` and keep sleeping off. Initialize the [runtime mount](https://docs.railway.com/volumes) once and retain the resulting `GUIDE_STORAGE_ID` for all starts. Configure the [health check](https://docs.railway.com/deployments/healthchecks) to reach `/readyz` even with host filtering enabled. Give staging its own volume, keys and private access. Use fictional stays and local outbox mode.
- Test through the real proxy. Exercise a large upload, the staff preview, staff-only publication, undo, conflicting edits, guest isolation and overdue jobs across a redeploy. Measure memory during concurrent uploads, downtime and disk growth.

**Proceed when** these tests pass without any public staging access, real email or production credentials.

### 3. Automate recovery before importing live data

Proposed targets are at most **one hour of lost changes** and **four hours to restore service**. Validate these in a timed exercise with whoever will respond to alerts.

1. Enable Railway daily and weekly backups explicitly. [Railway retains these for 6 and 27 days](https://docs.railway.com/volumes/backups) and [encrypts volumes and backups at rest](https://docs.railway.com/enterprise/security). Wiping a volume deletes its backups. Native restores stay in the same project and environment.
2. Every 30 minutes, run a single backup job inside the mounted service. Use [Node's SQLite backup API](https://nodejs.org/download/release/v24.15.0/docs/api/sqlite.html) for a [consistent online copy](https://www.sqlite.org/backup.html). A raw copy of the active database can miss [committed WAL changes](https://sqlite.org/wal.html). Keep the existing stopped-server full-directory copy as a manual fallback.
3. Capture completed uploads, including files used by older revisions and drafts. Publish files atomically, prevent cleanup during capture and verify every reference against the snapshot. Include checksums, timestamps, schema version and release ID. Exclude setup files and environment secrets. Mark a backup complete only after verifying the entire set.
4. Encrypt before transfer. Keep the recovery key outside the app and separate backup administration from the upload credential. Use unique object names, [retention locks](https://developers.cloudflare.com/r2/buckets/bucket-locks/) and [expiry rules](https://developers.cloudflare.com/r2/buckets/object-lifecycles/). Start with 48 hours of frequent copies and one daily copy for 30 days, subject to privacy review. Alert on failures and when the newest verified copy is over an hour old.
5. Before launch and monthly, restore an off-site copy to a fresh isolated volume with no outbound mail. Verify checksums, [SQLite integrity and foreign keys](https://www.sqlite.org/pragma.html#pragma_integrity_check), images, draft versions, publication history, undo and invitation states. Also rehearse native restore. Record the time taken and securely remove test copies.

**Proceed when** an operator can recover without the original volume. Before reopening a restored service, invalidate old sessions, reconcile revoked keys, deleted records and already-sent invitations, then enable only one queue processor.

### 4. Secure access and approve the data flow

- Use a branded HTTPS subdomain. Begin with DNS-only records and [Railway-managed TLS](https://docs.railway.com/networking/domains/working-with-domains). Verify the certificate, host and exact allowed origin. Cloudflare R2 works independently of the web proxy. If adding a proxy later, validate origin TLS and prevent direct access around it. Cache only fingerprinted public assets.
- Replace socket-address-only login limits in [staff](server.js), [visitor](surveys.js) and [Klubi](coupons.js) routes. Validate the [platform's headers](https://docs.railway.com/networking/public-networking/specs-and-limits) at a [trusted proxy boundary](https://expressjs.com/en/guide/behind-proxies.html). Combine per-client and account throttling. Test spoofed headers and multiple guests on campus Wi-Fi.
- The app currently has one staff password. Add named staff identities with [multifactor authentication](https://cheatsheetseries.owasp.org/cheatsheets/Authentication_Cheat_Sheet.html) for privileged screens, preview and related APIs. Preserve the existing review and publish flow. Keep setup private. Restrict hosting and backup access, store secrets outside Git, and exclude guest details, cookies, tokens and request bodies from logs.
- Keep Codex local initially. If production access is approved later, issue a separate expiring Pajulahti key with only the required content and draft permissions. Keep publishing and recovery staff-only. Claude and Copilot remain deferred.
- Review [processor terms, transfers and retention](https://eur-lex.europa.eu/eli/reg/2016/679/oj/eng/) for every provider. [Railway's DPA](https://railway.com/legal/dpa) lists no special-category data in Exhibit A. Check event names and survey free text before accepting real data. Set deletion periods for stays, answers, snapshots, logs, exports and backups. Verify photo rights before enabling bundled images.

**Proceed when** anonymous, guest, staff and assistant access tests pass, and the data owner approves what can be collected and retained.

### 5. Cut over and monitor

1. Freeze edits briefly and take a verified source backup. Transfer approved Pajulahti and shared content, draft and live versions, history, assistant review records and referenced uploads. Preserve attribution without transferring active credentials. Exclude sample stays, local sessions, API keys, setup codes and queued test campaigns. Compare source and destination before opening access.
2. Complete staff setup privately. Rehearse the full visit with fictional data, test language and QR links on real phones, and check the final domain before printing. Launch the guide first. Enable real guest imports and mail separately after sign-off and a controlled delivery test.
3. Monitor availability, errors, disk space, queue age, failed sends, backup freshness and spend. Assign an alert owner. For a failed release, revert compatible code against the current data. For damaged data, pause writes and sends, preserve the current volume, restore separately and reconcile newer records before switching traffic.

Review measured capacity and recovery times before adding Kisakallio. Revisit managed PostgreSQL and object storage if the single server cannot meet availability or recovery targets.
