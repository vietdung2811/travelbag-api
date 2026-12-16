import http from 'k6/http';
import { check, sleep } from 'k6';

const BASE_URL = __ENV.BASE_URL || 'http://localhost:5003';
const EMAIL = __ENV.LOAD_EMAIL || `k6-trips-${Date.now()}@travelbag.app`;
const PASSWORD = __ENV.LOAD_PASSWORD || 'matkhau123';
const SEED_TRIPS = Number(__ENV.SEED_TRIPS || 10);

export const options = {
  stages: [
    { duration: '20s', target: 50 },
    { duration: '30s', target: 100 },
    { duration: '30s', target: 200 },
    { duration: '20s', target: 200 },
    { duration: '15s', target: 0 },
  ],
  thresholds: {
    http_req_failed: ['rate<0.01'],
    http_req_duration: ['p(95)<500'],
  },
};

export function setup() {
  const register = http.post(
    `${BASE_URL}/v1/auth/register`,
    JSON.stringify({ email: EMAIL, password: PASSWORD }),
    { headers: { 'Content-Type': 'application/json' } },
  );

  let token = '';
  if (register.status === 201) {
    token = register.json('accessToken');
  } else {
    const login = http.post(
      `${BASE_URL}/v1/auth/login`,
      JSON.stringify({ email: EMAIL, password: PASSWORD }),
      { headers: { 'Content-Type': 'application/json' } },
    );
    check(login, { 'setup login ok': (res) => res.status === 200 });
    token = login.json('accessToken');
  }

  const headers = {
    'Content-Type': 'application/json',
    Authorization: `Bearer ${token}`,
  };

  for (let i = 0; i < SEED_TRIPS; i += 1) {
    const tripId = `k6-trip-${Date.now()}-${i}`;
    http.post(
      `${BASE_URL}/v1/trips`,
      JSON.stringify({
        id: tripId,
        name: `Load Test Trip ${i + 1}`,
        startDate: '2026-12-20',
        numberOfDays: 3,
        destinations: [],
        days: [
          {
            id: `${tripId}-d1`,
            dayNumber: 1,
            date: '2026-12-20',
            places: [
              {
                id: `${tripId}-p1`,
                position: 0,
                name: 'Ho Xuan Huong',
                provider: 'manual',
              },
            ],
          },
          {
            id: `${tripId}-d2`,
            dayNumber: 2,
            date: '2026-12-21',
            places: [],
          },
          {
            id: `${tripId}-d3`,
            dayNumber: 3,
            date: '2026-12-22',
            places: [],
          },
        ],
      }),
      { headers },
    );
  }

  return { token };
}

export default function (data) {
  const headers = { Authorization: `Bearer ${data.token}` };

  const list = http.get(`${BASE_URL}/v1/trips`, { headers });
  check(list, {
    'GET /v1/trips 200': (res) => res.status === 200,
    'GET /v1/trips array': (res) => Array.isArray(res.json()),
  });

  const summaries = http.get(`${BASE_URL}/v1/trips/summaries`, { headers });
  check(summaries, {
    'GET /v1/trips/summaries 200': (res) => res.status === 200,
  });

  sleep(0.2);
}
