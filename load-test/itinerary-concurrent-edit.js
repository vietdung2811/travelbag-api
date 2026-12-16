import http from 'k6/http';
import { check, sleep } from 'k6';
import { Counter } from 'k6/metrics';

const BASE_URL = __ENV.BASE_URL || 'http://localhost:5003';
const PASSWORD = __ENV.LOAD_PASSWORD || 'matkhau123';
const EDITORS = Number(__ENV.EDITORS || 10);

const versionConflicts = new Counter('itinerary_version_conflicts');
const successfulWrites = new Counter('itinerary_successful_writes');

export const options = {
  vus: EDITORS,
  iterations: EDITORS * 5,
  thresholds: {
    itinerary_successful_writes: [`count>=${EDITORS * 5}`],
    http_req_duration: ['p(95)<800'],
  },
};

const jsonHeaders = (token) => ({
  'Content-Type': 'application/json',
  Authorization: `Bearer ${token}`,
});

export function setup() {
  const stamp = Date.now();
  const ownerEmail = `k6-owner-${stamp}@travelbag.app`;
  const ownerReg = http.post(
    `${BASE_URL}/v1/auth/register`,
    JSON.stringify({ email: ownerEmail, password: PASSWORD }),
    { headers: { 'Content-Type': 'application/json' } },
  );
  check(ownerReg, { 'owner registered': (res) => res.status === 201 });
  const ownerToken = ownerReg.json('accessToken');

  const tripId = `k6-concurrent-${stamp}`;
  const dayId = `${tripId}-day-1`;

  const created = http.post(
    `${BASE_URL}/v1/trips`,
    JSON.stringify({
      id: tripId,
      name: 'Concurrent Itinerary Edit Test',
      startDate: '2026-12-20',
      numberOfDays: 1,
      destinations: [],
      days: [{ id: dayId, dayNumber: 1, date: '2026-12-20', places: [] }],
    }),
    { headers: jsonHeaders(ownerToken) },
  );
  check(created, { 'trip created': (res) => res.status === 201 });

  const tokens = [ownerToken];
  for (let i = 1; i < EDITORS; i += 1) {
    const email = `k6-editor-${stamp}-${i}@travelbag.app`;
    const reg = http.post(
      `${BASE_URL}/v1/auth/register`,
      JSON.stringify({ email, password: PASSWORD }),
      { headers: { 'Content-Type': 'application/json' } },
    );
    check(reg, { 'editor registered': (res) => res.status === 201 });
    tokens.push(reg.json('accessToken'));

    const invited = http.post(
      `${BASE_URL}/v1/trips/${tripId}/members`,
      JSON.stringify({ email, role: 'editor' }),
      { headers: jsonHeaders(ownerToken) },
    );
    check(invited, { 'editor added': (res) => res.status === 201 });
  }

  return { tripId, dayId, tokens };
}

export default function (data) {
  const token = data.tokens[(__VU - 1) % data.tokens.length];
  const headers = jsonHeaders(token);

  const tripRes = http.get(`${BASE_URL}/v1/trips/${data.tripId}`, { headers });
  check(tripRes, { 'read trip ok': (res) => res.status === 200 });
  let expectedVersion = tripRes.json('days.0.version');

  const stopId = `stop-vu${__VU}-iter${__ITER}-${Date.now()}`;
  for (let attempt = 0; attempt < 25; attempt += 1) {
    const res = http.post(
      `${BASE_URL}/v1/trips/${data.tripId}/days/${data.dayId}/places`,
      JSON.stringify({
        id: stopId,
        expectedVersion,
        name: `Stop VU ${__VU} #${__ITER}`,
        provider: 'manual',
      }),
      { headers },
    );

    if (res.status === 201 || res.status === 200) {
      successfulWrites.add(1);
      return;
    }

    if (res.status === 409 && res.json('code') === 'ITINERARY_VERSION_CONFLICT') {
      versionConflicts.add(1);
      expectedVersion = res.json('currentVersion');
      const baseDelay = Math.min(0.4, 0.015 * Math.pow(1.6, attempt));
      const jitteredDelay = baseDelay * (0.5 + Math.random());
      sleep(jitteredDelay);
      continue;
    }

    check(res, { 'unexpected status': () => false });
    return;
  }
}
