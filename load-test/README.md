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
