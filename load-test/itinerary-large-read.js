import http from 'k6/http';
import { check, sleep } from 'k6';

const BASE_URL = __ENV.BASE_URL || 'http://localhost:5003';
const EMAIL = __ENV.LOAD_EMAIL || `k6-large-${Date.now()}@travelbag.app`;
const PASSWORD = __ENV.LOAD_PASSWORD || 'matkhau123';
const DAYS = Number(__ENV.DAYS || 14);
const STOPS_PER_DAY = Number(__ENV.STOPS_PER_DAY || 15);

export const options = {
  stages: [
    { duration: '10s', target: 50 },
    { duration: '20s', target: 100 },
    { duration: '10s', target: 0 },
  ],
  thresholds: {
    http_req_failed: ['rate<0.01'],
    http_req_duration: ['p(95)<500'],
  },
};

const addDays = (startDate, offset) => {
  const value = new Date(`${startDate}T00:00:00.000Z`);
  value.setUTCDate(value.getUTCDate() + offset);
  return value.toISOString().slice(0, 10);
};

export function setup() {
  const reg = http.post(
    `${BASE_URL}/v1/auth/register`,
    JSON.stringify({ email: EMAIL, password: PASSWORD }),
    { headers: { 'Content-Type': 'application/json' } },
  );
  check(reg, { 'register ok': (res) => res.status === 201 });
  const token = reg.json('accessToken');

  const tripId = `k6-large-trip-${Date.now()}`;
  const startDate = '2026-12-20';
  const days = [];

  for (let d = 0; d < DAYS; d += 1) {
    const dayId = `${tripId}-day-${d + 1}`;
    const places = [];
    for (let p = 0; p < STOPS_PER_DAY; p += 1) {
      const hour = String(7 + Math.floor(p / 2)).padStart(2, '0');
      const startMin = p % 2 === 0 ? '00' : '30';
      const endMin = p % 2 === 0 ? '25' : '55';
      places.push({
        id: `${dayId}-stop-${p + 1}`,
        position: p,
        name: `Stop Day ${d + 1} #${p + 1}`,
        note: `Detailed itinerary notes for stop ${p + 1} on day ${d + 1}`,
        provider: 'manual',
        address: `${10 + p} Tran Hung Dao, Da Lat`,
        latitude: 11.94 + d * 0.001 + p * 0.0002,
        longitude: 108.45 + d * 0.001 + p * 0.0002,
        startTime: `${hour}:${startMin}`,
        endTime: `${hour}:${endMin}`,
        activity: 'sightseeing',
      });
    }
    days.push({
      id: dayId,
      dayNumber: d + 1,
      date: addDays(startDate, d),
      places,
    });
  }

  const created = http.post(
    `${BASE_URL}/v1/trips`,
    JSON.stringify({
      id: tripId,
      name: `Large Itinerary (${DAYS} days x ${STOPS_PER_DAY} stops)`,
      startDate,
      numberOfDays: DAYS,
      destinations: [],
      days,
    }),
    {
      headers: {
        'Content-Type': 'application/json',
        Authorization: `Bearer ${token}`,
      },
    },
  );
  check(created, { 'large trip created': (res) => res.status === 201 });

  return { token, tripId, expectedDays: DAYS, expectedStops: DAYS * STOPS_PER_DAY };
}

export default function (data) {
  const res = http.get(`${BASE_URL}/v1/trips/${data.tripId}`, {
    headers: { Authorization: `Bearer ${data.token}` },
  });

  check(res, {
    'GET large trip 200': (r) => r.status === 200,
    'has ETag': (r) => Boolean(r.headers.ETag || r.headers.Etag),
    'all days & stops returned': (r) => {
      if (r.status !== 200) return false;
      const body = r.json();
      const totalStops = (body.days || []).reduce(
        (sum, day) => sum + (day.places || []).length,
        0,
      );
      return body.days?.length === data.expectedDays && totalStops === data.expectedStops;
    },
  });

  sleep(0.1);
}
