# Arrival load and storage failure rehearsal

On 30 December 2026 both campus candidates passed the [local rehearsal](../tests/arrival-load.js). All requests stayed on loopback. Each campus used a separate disposable PostgreSQL 18 database with the production schema, restricted application login and fictional stays. The Vercel host and private storage marker were simulated. No customer deployment, mail delivery or backup schedule was involved.

## What the test covers

Twelve clients shared one simulated network address. Each completed ten arrivals without a pause between them. The 600 timed requests per campus comprised 60 full public guide reads, 60 conditional reads and 120 four-request stays. Each stay signed in, checked the expected programme, signed out and verified that the old session no longer returned a programme. No visit sessions remained. The guide had already been opened once before timing began.

Each campus then received 12 conditional guide reads and 12 sign-in attempts with the wrong private store origin. All 24 returned HTTP 503 with a closed response, no cookie and no new session. After the marker matched again, readiness returned HTTP 200, the guide matched the original and the 12 guests completed their stays successfully. These checks are outside the timed interval.

## Measurements

| Trial | Campus | Guide median / p95 | Four-request stay median / p95 | Elapsed | Arrivals/s | Node CPU | Sampled RSS |
| --- | --- | ---: | ---: | ---: | ---: | ---: | ---: |
| 1 | Pajulahti | 68 / 749 ms | 496 / 816 ms | 6.738 s | 17.81 | 2.359 s | 139 MiB |
| 1 | Kisakallio | 69 / 389 ms | 428 / 789 ms | 5.845 s | 20.53 | 2.032 s | 184 MiB |
| 2 | Pajulahti | 47 / 432 ms | 289 / 598 ms | 4.322 s | 27.76 | 2.297 s | 141 MiB |
| 2 | Kisakallio | 38 / 348 ms | 236 / 596 ms | 3.845 s | 31.21 | 2.063 s | 185 MiB |

Both trials passed all assertions. The same workloads ran faster on the second trial at both sites. Each trial used a fresh cluster and ran Pajulahti first and Kisakallio second in the same Node process. CPU time and maximum sampled resident memory cover the local HTTP client and application together. PostgreSQL ran separately. Memory can carry over between campuses. Workstation activity, the simulated storage response and the absence of network delays limit comparisons.

## Matched preview day

The first full comparison covers 29 December 08:00 to 30 December 08:00 UTC, end exclusive. These are existing preview requests. The load generator never contacted a hosted service.

| Observed measure | Pajulahti | Kisakallio |
| --- | ---: | ---: |
| Guide / outbox / backup requests | 364 / 54 / 48 | 429 / 53 / 48 |
| HTTP 5xx across the three projects | 0 | 0 |
| Successful outbox and backup cron calls | 48 each | 48 each |
| Distinct verified OIDC backup slots | 48 of 48 | 48 of 48 |
| Successful Neon compute starts | 58 | 57 |
| Start duration median / p95 | 651 / 3,056 ms | 693 / 2,397 ms |
| Compute, CU-hours | 1.598 | 1.563 |
| Neon public transfer, bytes | 33,008,127 | 12,079,118 |
| Root storage usage, byte-months | 1,092,960 | 1,088,571 |
| Restore history usage, byte-months | 983,467 | 663,530 |
| Vercel billed charges for the three projects, USD | 0.0522 | 0.0560 |

The read-only verifier checked each signed receipt, encrypted manifest checksum, slot and 18-table count. The provider request counts include probes. Start durations are Neon operations, separate from end-to-end response times. Storage figures sum the 24 hourly usage records and do not measure current database size. Vercel figures sum the guide, outbox and backup project groups. They exclude unassigned and separately billed services. The traffic differed and no representative hosted arrival peak was established.

Continue the same UTC window through 5 January 2027 at 08:00 for the first seven days. Preserve request aggregates while available. Compare the same metrics, reconcile separately billed items and investigate failures or missing slots. Include another window if the week lacks a representative arrival period. Agree cost limits and check provider budget alerts with finance before relying on a monthly estimate.

## Repeat and follow up

[Review CI](../.github/workflows/review.yml) runs the same command last in **PostgreSQL guide workflows** on PRs to main. It reuses that job's build and disposable PostgreSQL 18 service. Each campus fixture creates its own database and restricted application login. The step has three minutes within the ten-minute job. Both campus assertions must pass. Read the two aggregate measurements in the job log as diagnostics only. The step uploads no fixture data or performance artifact.

1. Use Node 24, install dependencies with `npm ci` and run `npm run build` without database variables.
2. Follow the [disposable cluster setup](../postgres/README.md#run-the-contracts). Set `GUIDE_TEST_POSTGRES` only in the test shell, pointing to the throwaway administrator on `127.0.0.1` and database `postgres`.
3. Run `npm run test:arrival-load`. Record the two result lines, discard the cluster and close the test shell.

Use the [operational review](READINESS.md#decisions-before-customer-use) to compare seven aligned days, including a representative busy arrival period. Check request volume, errors, start latency, compute, storage, transfer and project charges together. Local timings alone cannot establish hosted capacity, acceptable guest wait times or monthly costs.
