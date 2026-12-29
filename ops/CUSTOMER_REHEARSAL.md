# Isolated customer application rehearsal

Run this exercise before considering a hosted candidate. It uses the two campus packages, disposable PostgreSQL 18 databases and a mobile Chromium browser. It never needs a Vercel account, a production login, a real stay or an email provider. Keep the [production services closed](PRODUCTION.md#before-opening-customer-access).

## Run locally

1. Use Node 24, `npm ci` and `npm run build`. Install Chrome or set `CHROME_PATH` to a local Chromium executable.
2. Point `GUIDE_TEST_POSTGRES` at a [disposable cluster](../postgres/README.md#run-the-contracts) on `127.0.0.1` with the database name `postgres`. The test creates and drops databases and roles. Never supply a shared database or a hosted connection.
3. Run `node --experimental-test-module-mocks --test --test-concurrency=1 tests/customer-rehearsal.js`. Require a pass for each campus. The generated packages under `tmp` are for this exercise only.

## What a pass covers

- The builder pins a separate candidate and a closed fallback for each campus. The application connects with the restricted app role. The worker and backup roles remain disabled.
- A simulated HTTPS request for the wrong campus and a plain HTTP request fail. The candidate stops serving the guide when the private store marker points to the wrong origin.
- A signed-out guest can read the arrival page at 375 CSS pixels in Finnish, English and Swedish. The other campus and map routes stay unavailable.
- A fictional guest can retrieve a private programme with the matching email and stay code. The session cannot access staff documents and stops working after sign-out.
- Fictional marketing and publisher accounts require MFA. Marketing saves a draft. The publisher releases only a current revision. A stale save or publication fails. Guests cannot read the draft image before publication.
- Restoring the previous version changes only the draft until a publisher releases it. The original guest response returns, the withdrawn image is private again and the separate closed package refuses requests even with a staff session.

## Protected hosted verification

The local fixture substitutes the database endpoint and Blob SDK. For a hosted check, use separately approved disposable projects, empty databases and private stores. Check the reviewed file tree and prepare the closed and candidate packages for each campus. In the disposable copies, pin only the hostname suffix to the temporary project domains. Retain the project, region, database role, image marker and HTTPS checks. Never use a customer project for this test.

On 29 December 2026 both candidates built from [PR #40](https://github.com/HomeTeamHeroes/3k-guests/pull/40) returned HTTP 200 for HTML and the public guide API, but the client script, stylesheet and logo returned 404. The phone page was blank. The corrected candidate explicitly includes `private-assets/**` in the server function. The closed fallback is unchanged.

1. Require sign-in on every deployment URL. Use only a temporary automation header on that specific project. Keep the queue paused. Confirm an anonymous request reaches the Vercel sign-in challenge and that a request through a noncanonical deployment host cannot load the candidate.
2. Verify the closed package first. Health and storage readiness should return 200. Guest, staff and guide API routes should return 503. Record the deployment ID privately.
3. Switch only the test address to the candidate. Confirm all generated assets match the local files, including lazy-loaded bundles, fonts and logos. Open the arrival page in all three languages on a phone viewport. Verify the heading is visible and the page fits the screen.
4. Repeat the fictional stay, MFA and publication checks above. Use a real direct upload to private Blob storage. Check access before publication, after publication and after restoring and publishing the original. Check the successful upload leaves no temporary original.
5. Return the test address to the recorded closed deployment. Repeat the closed-route checks, revoke automation and staff access, verify revocation and remove the disposable resources. Recheck both customer projects and the separate preview schedules. Keep the customer projects closed.

### Results on 29 December 2026

Pajulahti and Kisakallio each used an isolated sign-in-only Vercel project, a separate Frankfurt Neon PostgreSQL 18 database and a private Frankfurt Blob store. The corrected test builds differed from their first hosted copies only in the bundling configuration. The alternate deployment hosts rejected the candidate with HTTP 403 even after Vercel authentication.

| Check | Result at each campus |
| --- | --- |
| Delivery | All 37 private package assets matched the build byte for byte. Anonymous requests for the guide, admin and sampled assets reached Vercel sign-in. |
| Phone | The arrival heading appeared in Finnish, English and Finland Swedish at 375 CSS pixels without horizontal overflow. The map and other campus routes returned 404. |
| Access | A fictional stay unlocked only its programme. Sign-out ended access. Marketing and publishing required separate MFA accounts. Role violations and stale saves or publications failed. |
| Images and content | A direct upload produced one WebP and left zero temporary originals. The private origin denied anonymous reads. The draft image became guest-readable only after publication. Restoring and publishing the original returned the exact guest response and withdrew the image. |
| Deployment rollback | Both temporary addresses returned to their original closed deployments. Health and storage checks returned 200. The guest page, admin page and guide API returned 503. |
| Test data | No enabled staff, active staff or stay sessions, or invitations remained after the exercise. No customer data was used. |

This exercise covered the isolated hosts. Customer DNS, real account enrolment, production backups, independent monitoring and live mail remain separate decisions.
