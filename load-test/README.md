# Load Testing (k6)

Two scenarios are included to verify read scalability and optimistic concurrency under load.

## Prerequisites

- Running API (`npm run start:dev` or `docker compose up -d --wait`)
- [k6](https://k6.io/) installed

## 1. Trip list ramp (50 -> 200 VU)

Tests `GET /v1/trips` and `GET /v1/trips/summaries` while ramping from 50 to 200 virtual users:

```bash
k6 run load-test/trips-list.js
```

Custom target or seed size:

```bash
BASE_URL=http://localhost:5003 SEED_TRIPS=20 k6 run load-test/trips-list.js
```

To compare with and without the `members.userId` index, drop/recreate the index in MongoDB (`db.trips.dropIndex('members.userId_1')`) and compare `http_req_duration` p95.

## 2. Concurrent itinerary day edits

Multiple editors concurrently append stops to the same `itinerary_days` document, exercising `409 ITINERARY_VERSION_CONFLICT` with `currentVersion` retry:

```bash
k6 run load-test/itinerary-concurrent-edit.js
```

Custom concurrency:

```bash
EDITORS=15 k6 run load-test/itinerary-concurrent-edit.js
```

## Measured Local Benchmarks (Docker Compose + `grafana/k6`)

| Scenario | VUs / Duration | Requests & RPS | Success / Conflicts | Latency (`med / avg / p95`) |
| --- | --- | --- | --- | --- |
| `trips-list.js` (`GET /v1/trips` + `/summaries`) | 50 -> 200 VU (`1m55.5s`) | 36,627 (`317.1/s`) | 100% checks (`0.00%` error) | `223.15ms / 248.77ms / 522.43ms` |
| `itinerary-large-read.js` (before `.lean()`, 14d x 15 stops) | 50 -> 100 VU (`40.3s`) | 3,002 (`74.5/s`) | 100% checks (`0.00%` error, `312 MB`) | `652.66ms / 657.89ms / 1.30s` |
| `itinerary-large-read.js` (after `.lean()`, 14d x 15 stops) | 50 -> 100 VU (`40.4s`) | **4,283 (`106.0/s`, +42.4%)** | 100% checks (`0.00%` error, `444 MB`) | **`402.09ms / 426.28ms / 1.00s`** |
| `itinerary-concurrent-edit.js` (fixed `20ms` retry) | 10 VU, 50 iters (`4.0s`) | 475 (`119.6/s`) | 47/50 writes, 358 `409` conflicts | `48.14ms / 48.10ms / 73.43ms` |
| `itinerary-concurrent-edit.js` (exp backoff + jitter) | 10 VU, 50 iters (`6.4s`) | 236 (`37.1/s`) | **50/50 writes**, 116 `409` conflicts (`-67.6%`) | `20.22ms / 28.99ms / 86.09ms` |
