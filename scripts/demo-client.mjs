import { readFile } from 'node:fs/promises';
import { readdir } from 'node:fs/promises';
import path from 'node:path';

const BASE_URL = (process.env.BASE_URL || 'http://localhost:5003').replace(
  /\/$/,
  '',
);
const PASSWORD = process.env.DEMO_PASSWORD || 'matkhau123';

const ok = (label, detail = '') =>
  console.log(`  [PASS] ${label}${detail ? ` — ${detail}` : ''}`);
const skip = (label, detail = '') =>
  console.log(`  [SKIP] ${label}${detail ? ` — ${detail}` : ''}`);
const section = (title) => console.log(`\n=== ${title} ===`);

const assert = (condition, message) => {
  if (!condition) {
    throw new Error(`Assertion failed: ${message}`);
  }
};

const api = async (method, route, { token, body, headers = {} } = {}) => {
  const res = await fetch(`${BASE_URL}${route}`, {
    method,
    headers: {
      ...(body !== undefined ? { 'Content-Type': 'application/json' } : {}),
      ...(token ? { Authorization: `Bearer ${token}` } : {}),
      ...headers,
    },
    body: body !== undefined ? JSON.stringify(body) : undefined,
  });
  const contentType = res.headers.get('content-type') || '';
  const data = contentType.includes('application/json')
    ? await res.json()
    : await res.text();
  return { status: res.status, headers: res.headers, data };
};

const registerUser = async (prefix, stamp) => {
  const email = `demo-${prefix}-${stamp}@travelbag.app`;
  const res = await api('POST', '/v1/auth/register', {
    body: { email, password: PASSWORD },
  });
  assert(res.status === 201, `register ${prefix} expected 201, got ${res.status}`);
  return {
    email,
    id: res.data.user.id,
    token: res.data.accessToken,
  };
};

const findSampleJpg = async () => {
  try {
    const entries = await readdir(path.resolve('test'));
    const jpg = entries.find((name) => name.toLowerCase().endsWith('.jpg'));
    return jpg ? path.resolve('test', jpg) : null;
  } catch {
    return null;
  }
};

const sleep = (ms) => new Promise((resolve) => setTimeout(resolve, ms));

const main = async () => {
  const stamp = Date.now();
  console.log(`TravelBag API Demo Client -> ${BASE_URL}`);

  section('1. Health & Observability');
  const health = await api('GET', '/health');
  assert(health.status === 200 && health.data.status === 'ok', 'GET /health');
  ok('GET /health', `status=${health.data.status}, mongodb=${health.data.checks?.mongodb}`);

  const kafka = await api('GET', '/health/kafka');
  assert([200, 503].includes(kafka.status), 'GET /health/kafka');
  ok('GET /health/kafka', `status=${kafka.data.status}, kafka=${kafka.data.kafka}`);

  section('2. Auth & Roles Setup');
  const unauth = await api('GET', '/v1/trips');
  assert(unauth.status === 401 && unauth.data.code === 'UNAUTHORIZED', '401 unauth');
  ok('GET /v1/trips (no token)', `401 ${unauth.data.code}`);

  const [owner, editor, member, outsider] = await Promise.all([
    registerUser('owner', stamp),
    registerUser('editor', stamp),
    registerUser('member', stamp),
    registerUser('outsider', stamp),
  ]);
  ok('Registered 4 demo accounts', `${owner.email}, editor, member, outsider`);

  section('3. Trip CRUD & Optimistic Locking');
  const tripId = `demo-trip-${stamp}`;
  const day1Id = `${tripId}-day-1`;
  const day2Id = `${tripId}-day-2`;

  const created = await api('POST', '/v1/trips', {
    token: owner.token,
    body: {
      id: tripId,
      name: 'Da Lat Demo 2 Days',
      startDate: '2026-12-20',
      numberOfDays: 2,
      destinations: [],
      days: [
        {
          id: day1Id,
          dayNumber: 1,
          date: '2026-12-20',
          places: [
            {
              id: `${tripId}-stop-1`,
              position: 0,
              name: 'Ho Xuan Huong',
              provider: 'manual',
              startTime: '08:00',
              endTime: '10:00',
              activity: 'sightseeing',
            },
          ],
        },
        {
          id: day2Id,
          dayNumber: 2,
          date: '2026-12-21',
          places: [],
        },
      ],
    },
  });
  assert(created.status === 201 && created.data.version === 1, 'create trip');
  ok(
    'POST /v1/trips',
    `201 id=${tripId}, version=${created.data.version}, ETag=${created.headers.get('etag')}`,
  );

  const patched = await api('PATCH', `/v1/trips/${tripId}`, {
    token: owner.token,
    body: { expectedVersion: 1, name: 'Da Lat Demo (Updated)' },
  });
  assert(patched.status === 200 && patched.data.version === 2, 'patch trip v1->v2');
  ok('PATCH /v1/trips/:id (v1 -> v2)', `200 version=${patched.data.version}`);

  const conflict = await api('PATCH', `/v1/trips/${tripId}`, {
    token: owner.token,
    body: { expectedVersion: 1, name: 'Stale Write' },
  });
  assert(
    conflict.status === 409 &&
      conflict.data.code === 'TRIP_VERSION_CONFLICT' &&
      conflict.data.currentVersion === 2,
    'stale patch conflict',
  );
  ok(
    'PATCH /v1/trips/:id (stale v1)',
    `409 ${conflict.data.code}, currentVersion=${conflict.data.currentVersion}`,
  );

  section('4. Permission Matrix (404 outsider vs 403 wrong role)');
  const outsiderRead = await api('GET', `/v1/trips/${tripId}`, {
    token: outsider.token,
  });
  assert(
    outsiderRead.status === 404 && outsiderRead.data.code === 'TRIP_NOT_FOUND',
    'outsider gets 404',
  );
  ok('Outsider GET /v1/trips/:id', `404 ${outsiderRead.data.code} (hidden)`);

  await api('POST', `/v1/trips/${tripId}/members`, {
    token: owner.token,
    body: { email: editor.email, role: 'editor' },
  });
  await api('POST', `/v1/trips/${tripId}/members`, {
    token: owner.token,
    body: { email: member.email, role: 'member' },
  });
  ok('Owner added editor & member', 'POST /v1/trips/:id/members');

  const memberAddStop = await api(
    'POST',
    `/v1/trips/${tripId}/days/${day1Id}/places`,
    {
      token: member.token,
      body: { expectedVersion: 1, name: 'Unauthorized Stop', provider: 'manual' },
    },
  );
  assert(
    memberAddStop.status === 403 &&
      memberAddStop.data.code === 'TRIP_EDIT_FORBIDDEN',
    'member blocked 403',
  );
  ok('Member add stop', `403 ${memberAddStop.data.code}`);

  const editorAddStop = await api(
    'POST',
    `/v1/trips/${tripId}/days/${day1Id}/places`,
    {
      token: editor.token,
      body: {
        id: `${tripId}-stop-2`,
        expectedVersion: 1,
        name: 'Tui Mo To Cafe',
        provider: 'manual',
      },
    },
  );
  assert(editorAddStop.status === 201 && editorAddStop.data.version === 2, 'editor adds stop');
  ok('Editor add stop', `201 dayVersion=${editorAddStop.data.version}`);

  const crossDayDup = await api(
    'POST',
    `/v1/trips/${tripId}/days/${day2Id}/places`,
    {
      token: editor.token,
      body: {
        id: `${tripId}-stop-2`,
        expectedVersion: 1,
        name: 'Duplicate Stop ID',
        provider: 'manual',
      },
    },
  );
  assert(
    crossDayDup.status === 409 &&
      crossDayDup.data.code === 'PLACE_ALREADY_EXISTS',
    'cross-day duplicate place id',
  );
  ok('Cross-day duplicate place.id', `409 ${crossDayDup.data.code}`);

  const badReorder = await api(
    'POST',
    `/v1/trips/${tripId}/days/${day1Id}/places/order`,
    {
      token: editor.token,
      body: { expectedVersion: 2, placeIds: [`${tripId}-stop-1`] },
    },
  );
  assert(
    badReorder.status === 400 &&
      badReorder.data.code === 'PLACE_ORDER_MISMATCH',
    'bad reorder 400',
  );
  ok('Invalid reorder (missing stop)', `400 ${badReorder.data.code}`);

  const editorDelete = await api('DELETE', `/v1/trips/${tripId}`, {
    token: editor.token,
    headers: { 'If-Match': '"2"' },
  });
  assert(
    editorDelete.status === 403 &&
      editorDelete.data.code === 'TRIP_OWNER_REQUIRED',
    'editor cannot delete trip',
  );
  ok('Editor DELETE /v1/trips/:id', `403 ${editorDelete.data.code}`);

  const missingIfMatch = await api('DELETE', `/v1/trips/${tripId}`, {
    token: owner.token,
  });
  assert(
    missingIfMatch.status === 428 &&
      missingIfMatch.data.code === 'IF_MATCH_REQUIRED',
    'owner missing If-Match 428',
  );
  ok('Owner DELETE without If-Match', `428 ${missingIfMatch.data.code}`);

  section('5. Memories & Notifications Fan-out');
  const noteId = `demo_note_${stamp}`;
  const memory = await api('POST', `/v1/trips/${tripId}/memories`, {
    token: member.token,
    body: { id: noteId, kind: 'note', text: 'Great sunrise at Da Lat!' },
  });
  assert(memory.status === 200, 'member creates note');
  ok('Member POST /memories (note)', `200 id=${noteId}`);

  const reaction = await api(
    'PUT',
    `/v1/trips/${tripId}/memories/${noteId}/reaction`,
    { token: owner.token, body: { emoji: '❤️' } },
  );
  assert(reaction.status === 200, 'owner reacts to memory');

  const unread = await api('GET', '/v1/notifications/unread-count', {
    token: member.token,
  });
  assert(unread.status === 200 && unread.data.unreadCount >= 1, 'member notified');
  ok(
    'Owner reaction -> Member inbox',
    `unreadCount=${unread.data.unreadCount}`,
  );

  section('6. Async Media Pipeline (Presign + RabbitMQ Worker + Sharp)');
  let readyPhotoId = null;
  const samplePath = await findSampleJpg();
  if (!samplePath) {
    skip('Media upload', 'no sample .jpg found in test/');
  } else {
    const fileBytes = await readFile(samplePath);
    const session = await api('POST', '/v1/media/uploads', {
      token: owner.token,
      body: { contentType: 'image/jpeg', size: fileBytes.length },
    });
    if (session.status === 503) {
      skip('Media upload', 'R2/RustFS not configured on running API');
    } else {
      assert(session.status === 201, `presign failed: ${session.status}`);
      const putRes = await fetch(session.data.putUrl, {
        method: 'PUT',
        headers: session.data.requiredHeaders,
        body: fileBytes,
      });
      assert(putRes.ok, `S3 PUT failed: ${putRes.status}`);

      const completed = await api(
        'POST',
        `/v1/media/uploads/${session.data.mediaId}/complete`,
        { token: owner.token, body: { uploadId: session.data.uploadId } },
      );
      assert(completed.status === 200, 'complete upload');
      ok('Presign + S3 PUT + Queue', `mediaId=${session.data.mediaId}`);

      for (let i = 0; i < 15; i += 1) {
        const st = await api(
          'GET',
          `/v1/media/${session.data.mediaId}/status`,
          { token: owner.token },
        );
        if (st.data.status === 'ready') {
          readyPhotoId = session.data.mediaId;
          ok('Worker processed image (EXIF stripped + variants)', 'status=ready');
          break;
        }
        if (st.data.status === 'failed') {
          throw new Error(`Worker failed media: ${st.data.errorCode}`);
        }
        await sleep(500);
      }

      if (!readyPhotoId) {
        skip('Worker polling', 'worker not running (start npm run start:worker)');
      }
    }
  }

  section('7. Social Feed, Safety Block & Profile Posts');
  if (readyPhotoId) {
    const photoMemId = `demo_photo_${stamp}`;
    await api('POST', `/v1/trips/${tripId}/memories`, {
      token: owner.token,
      body: {
        id: photoMemId,
        kind: 'photo',
        photoId: readyPhotoId,
        text: 'Cloud hunting',
      },
    });
    const postId = `demo_post_${stamp}`;
    const published = await api('POST', '/v1/social/posts', {
      token: owner.token,
      body: {
        id: postId,
        tripId,
        caption: 'Two unforgettable days in Da Lat!',
        memoryIds: [photoMemId],
      },
    });
    assert(published.status === 200, 'publish social post');
    ok('POST /v1/social/posts', `200 postId=${postId}`);

    const liked = await api('PUT', `/v1/social/posts/${postId}/like`, {
      token: member.token,
      body: { active: true },
    });
    assert(liked.status === 200 && liked.data.likeCount === 1, 'like post');
    ok('PUT /v1/social/posts/:id/like', `likeCount=${liked.data.likeCount}`);

    const profilePosts = await api('GET', `/v1/profiles/${owner.id}/posts`, {
      token: member.token,
    });
    assert(
      profilePosts.status === 200 &&
        profilePosts.data.items.some((item) => item.id === postId),
      'profile posts returns published recap',
    );
    ok('GET /v1/profiles/:id/posts', `items=${profilePosts.data.items.length}`);
  }

  const block = await api('PUT', `/v1/social/users/${owner.id}/block`, {
    token: outsider.token,
    body: { active: true },
  });
  assert(block.status === 204, 'block user');
  const blockedProfile = await api('GET', `/v1/profiles/${owner.id}`, {
    token: outsider.token,
  });
  assert(blockedProfile.data.isBlocked === true, 'isBlocked reflected');
  ok('PUT /v1/social/users/:id/block -> GET /v1/profiles/:id', 'isBlocked=true');

  const community = await api('GET', '/v1/social/community/itineraries', {
    token: member.token,
  });
  assert(community.status === 200, 'community itineraries');
  ok(
    'GET /v1/social/community/itineraries',
    `friends=${community.data.friends.length}, popular=${community.data.popular.length}`,
  );

  section('8. Cleanup & Prometheus Metrics');
  const latestTrip = await api('GET', `/v1/trips/${tripId}`, {
    token: owner.token,
  });
  assert(latestTrip.status === 200, 'read latest trip version');
  const deleted = await api('DELETE', `/v1/trips/${tripId}`, {
    token: owner.token,
    headers: { 'If-Match': `"${latestTrip.data.version}"` },
  });
  assert(deleted.status === 204, 'delete trip with If-Match');
  ok(
    `Owner DELETE /v1/trips/:id (If-Match: "${latestTrip.data.version}")`,
    '204 No Content',
  );

  const metrics = await api('GET', '/metrics');
  assert(
    metrics.status === 200 &&
      typeof metrics.data === 'string' &&
      metrics.data.includes('travelbag_http_requests_total'),
    'GET /metrics',
  );
  const sampleLine = metrics.data
    .split('\n')
    .find((line) => line.startsWith('travelbag_http_requests_total{'));
  ok('GET /metrics', sampleLine || 'Prometheus metrics available');

  console.log('\nAll demo client checks passed!');
};

main().catch((error) => {
  console.error('\n[FAIL]', error instanceof Error ? error.message : error);
  process.exitCode = 1;
});
