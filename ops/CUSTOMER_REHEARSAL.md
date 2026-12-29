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

## What still needs a hosted test

The browser requests go to a loopback HTTP server. The fixture supplies the proxy headers and substitutes the database endpoint and private Blob SDK. The application executes real SQL and serves a generated WebP. This does not verify Vercel routing, TLS, deployment protection, Neon pooling or Blob permissions. Use a separately approved isolated environment to check those, direct uploads and a real deployment rollback. Keep the live backup schedules independent. A local pass gives no approval to connect production, change DNS, import customers, send mail or launch.
