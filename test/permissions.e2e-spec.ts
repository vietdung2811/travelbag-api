import type { Server } from 'node:http';
import { INestApplication, ValidationPipe } from '@nestjs/common';
import { Test } from '@nestjs/testing';
import cookieParser from 'cookie-parser';
import request from 'supertest';
import { AppModule } from '../src/app.module';

type ErrorBody = {
  code: string;
  currentVersion?: number;
  errors?: Record<string, string[]>;
};
type Session = { id: string; email: string; token: string };
type TripBody = {
  id: string;
  name: string;
  version: number;
  days: { id: string; version: number; places: { id: string }[] }[];
};
type LoginBody = { accessToken: string };
type MeBody = { id: string; email: string };
type FriendBody = { status: string; revision: string | null };
type ProfileBody = { version: number };
type MemoryBody = { id: string; isYou: boolean; canDelete: boolean };

const PASSWORD = 'matkhau123';
const describeWithDatabase =
  process.env.E2E_DATABASE === '1' ? describe : describe.skip;

const bodyOf = <T>(response: { body: unknown }): T => response.body as T;

describeWithDatabase('Permission matrix (e2e)', () => {
  let app: INestApplication;
  let server: Server;
  let owner: Session;
  let editor: Session;
  let member: Session;
  let outsider: Session;
  let friendA: Session;
  let friendB: Session;

  const stamp = Date.now();
  const tripId = `matrix-trip-${stamp}`;
  const memoryId = `matrix_memory_${stamp}`;

  const auth = (token: string) => `Bearer ${token}`;

  const call = (method: string, path: string) => {
    switch (method) {
      case 'get':
        return request(server).get(path);
      case 'post':
        return request(server).post(path);
      case 'put':
        return request(server).put(path);
      case 'patch':
        return request(server).patch(path);
      case 'delete':
        return request(server).delete(path);
      default:
        throw new Error(`Unsupported method ${method}`);
    }
  };

  const register = async (label: string): Promise<Session> => {
    const email = `matrix-${label}-${stamp}@travelbag.app`;

    await request(server)
      .post('/v1/auth/register')
      .send({ email, password: PASSWORD })
      .expect(201);

    const login = await request(server)
      .post('/v1/auth/login')
      .send({ email, password: PASSWORD })
      .expect(200);
    const token = bodyOf<LoginBody>(login).accessToken;

    const me = await request(server)
      .get('/v1/auth/me')
      .set('Authorization', auth(token))
      .expect(200);

    return { email, token, id: bodyOf<MeBody>(me).id };
  };

  const readTrip = async (token: string): Promise<TripBody> => {
    const response = await request(server)
      .get(`/v1/trips/${tripId}`)
      .set('Authorization', auth(token))
      .expect(200);

    return bodyOf<TripBody>(response);
  };

  const createTrip = async (token: string, id: string): Promise<TripBody> => {
    const response = await request(server)
      .post('/v1/trips')
      .set('Authorization', auth(token))
      .send({
        id,
        name: 'Permission matrix',
        startDate: '2026-12-14',
        numberOfDays: 1,
        days: [
          {
            id: 'day-1',
            dayNumber: 1,
            date: '2026-12-14',
            places: [
              { id: 'stop-1', position: 0, name: 'Stop 1' },
              { id: 'stop-2', position: 1, name: 'Stop 2' },
            ],
          },
        ],
      })
      .expect(201);

    return bodyOf<TripBody>(response);
  };

  const expectError = (
    response: { status: number; body: unknown },
    status: number,
    code: string,
  ): ErrorBody => {
    expect(response.status).toBe(status);
    const body = bodyOf<ErrorBody>(response);
    expect(body.code).toBe(code);
    return body;
  };

  beforeAll(async () => {
    const moduleRef = await Test.createTestingModule({
      imports: [AppModule],
    }).compile();
    app = moduleRef.createNestApplication();
    app.use(cookieParser());
    app.setGlobalPrefix('v1');
    app.useGlobalPipes(
      new ValidationPipe({
        whitelist: true,
        forbidNonWhitelisted: true,
        transform: true,
      }),
    );
    await app.init();
    server = app.getHttpServer() as Server;

    owner = await register('owner');
    editor = await register('editor');
    member = await register('member');
    outsider = await register('outsider');
    friendA = await register('friend-a');
    friendB = await register('friend-b');

    await createTrip(owner.token, tripId);

    await request(server)
      .post(`/v1/trips/${tripId}/members`)
      .set('Authorization', auth(owner.token))
      .send({ email: editor.email, role: 'editor' })
      .expect(201);
    await request(server)
      .post(`/v1/trips/${tripId}/members`)
      .set('Authorization', auth(owner.token))
      .send({ email: member.email, role: 'member' })
      .expect(201);
  });

  afterAll(async () => {
    await app.close();
  });

  describe('401 without a token', () => {
    const routes: [string, string][] = [
      ['get', '/v1/trips'],
      ['get', '/v1/trips/summaries'],
      ['post', '/v1/trips'],
      ['get', `/v1/trips/${tripId}`],
      ['patch', `/v1/trips/${tripId}`],
      ['delete', `/v1/trips/${tripId}`],
      ['post', `/v1/trips/${tripId}/start`],
      ['get', `/v1/trips/${tripId}/members`],
      ['post', `/v1/trips/${tripId}/members`],
      ['post', `/v1/trips/${tripId}/invitation`],
      ['post', `/v1/trips/${tripId}/days/day-1/places`],
      ['post', `/v1/trips/${tripId}/days/day-1/places/order`],
      ['get', `/v1/trips/${tripId}/memories`],
      ['post', `/v1/trips/${tripId}/memories`],
      ['delete', `/v1/trips/${tripId}/memories/${memoryId}`],
      ['get', '/v1/trip-invitations'],
      ['get', '/v1/profile'],
      ['put', '/v1/profile'],
      ['get', '/v1/friends'],
      ['get', '/v1/friends/search?email=someone@travelbag.app'],
    ];

    it.each(routes)('%s %s requires a token', async (method, path) => {
      const response = await call(method, path);
      expectError(response, 401, 'UNAUTHORIZED');
    });
  });

  describe('404 for an outsider', () => {
    it('hides the trip, members and memories', async () => {
      const paths = [
        `/v1/trips/${tripId}`,
        `/v1/trips/${tripId}/members`,
        `/v1/trips/${tripId}/memories`,
      ];

      for (const path of paths) {
        const response = await request(server)
          .get(path)
          .set('Authorization', auth(outsider.token));
        expectError(response, 404, 'TRIP_NOT_FOUND');
      }
    });

    it('hides writes behind the same 404', async () => {
      const edit = await request(server)
        .patch(`/v1/trips/${tripId}`)
        .set('Authorization', auth(outsider.token))
        .send({ expectedVersion: 1, name: 'Hijacked' });
      expectError(edit, 404, 'TRIP_NOT_FOUND');

      const memory = await request(server)
        .post(`/v1/trips/${tripId}/memories`)
        .set('Authorization', auth(outsider.token))
        .send({ id: memoryId, kind: 'note', text: 'I was here' });
      expectError(memory, 404, 'TRIP_NOT_FOUND');

      const stop = await request(server)
        .post(`/v1/trips/${tripId}/days/day-1/places`)
        .set('Authorization', auth(outsider.token))
        .send({ expectedVersion: 1, name: 'Unknown stop' });
      expectError(stop, 404, 'TRIP_NOT_FOUND');

      const remove = await request(server)
        .delete(`/v1/trips/${tripId}`)
        .set('Authorization', auth(outsider.token))
        .set('If-Match', '"1"');
      expectError(remove, 404, 'TRIP_NOT_FOUND');
    });
  });

  describe('403 for the wrong trip role', () => {
    it('blocks a member from editing the trip', async () => {
      const trip = await readTrip(member.token);
      const response = await request(server)
        .patch(`/v1/trips/${tripId}`)
        .set('Authorization', auth(member.token))
        .send({ expectedVersion: trip.version, name: 'Member edit' });

      expectError(response, 403, 'TRIP_EDIT_FORBIDDEN');
    });

    it('blocks a member from the itinerary', async () => {
      const trip = await readTrip(member.token);
      const response = await request(server)
        .post(`/v1/trips/${tripId}/days/day-1/places`)
        .set('Authorization', auth(member.token))
        .send({ expectedVersion: trip.days[0].version, name: 'Member stop' });

      expectError(response, 403, 'TRIP_EDIT_FORBIDDEN');
    });

    it('blocks a member from starting the trip', async () => {
      const trip = await readTrip(member.token);
      const response = await request(server)
        .post(`/v1/trips/${tripId}/start`)
        .set('Authorization', auth(member.token))
        .send({ expectedVersion: trip.version });

      expectError(response, 403, 'TRIP_EDIT_FORBIDDEN');
    });

    it('blocks an editor from owner-only actions', async () => {
      const trip = await readTrip(editor.token);
      const invite = await request(server)
        .post(`/v1/trips/${tripId}/members`)
        .set('Authorization', auth(editor.token))
        .send({ email: outsider.email });
      expectError(invite, 403, 'TRIP_OWNER_REQUIRED');

      const role = await request(server)
        .patch(`/v1/trips/${tripId}/members/${member.id}`)
        .set('Authorization', auth(editor.token))
        .send({ role: 'editor' });
      expectError(role, 403, 'TRIP_OWNER_REQUIRED');

      const link = await request(server)
        .post(`/v1/trips/${tripId}/invitation`)
        .set('Authorization', auth(editor.token));
      expectError(link, 403, 'TRIP_OWNER_REQUIRED');

      const remove = await request(server)
        .delete(`/v1/trips/${tripId}`)
        .set('Authorization', auth(editor.token))
        .set('If-Match', `"${trip.version}"`);
      expectError(remove, 403, 'TRIP_OWNER_REQUIRED');
    });

    it('blocks a member from removing someone else', async () => {
      const response = await request(server)
        .delete(`/v1/trips/${tripId}/members/${editor.id}`)
        .set('Authorization', auth(member.token));

      expectError(response, 403, 'TRIP_OWNER_REQUIRED');
    });
  });

  describe('409 on a stale version', () => {
    it('rejects a trip edit with the version the client already used', async () => {
      const trip = await readTrip(owner.token);
      const first = await request(server)
        .patch(`/v1/trips/${tripId}`)
        .set('Authorization', auth(owner.token))
        .send({ expectedVersion: trip.version, name: 'Permission matrix v2' })
        .expect(200);
      expect(bodyOf<TripBody>(first).version).toBe(trip.version + 1);

      const stale = await request(server)
        .patch(`/v1/trips/${tripId}`)
        .set('Authorization', auth(owner.token))
        .send({ expectedVersion: trip.version, name: 'Permission matrix v3' });

      const body = expectError(stale, 409, 'TRIP_VERSION_CONFLICT');
      expect(body.currentVersion).toBe(trip.version + 1);
    });

    it('rejects an itinerary edit with a stale day version', async () => {
      const trip = await readTrip(owner.token);
      const day = trip.days[0];

      await request(server)
        .post(`/v1/trips/${tripId}/days/day-1/places`)
        .set('Authorization', auth(owner.token))
        .send({
          expectedVersion: day.version,
          name: 'Stop 3',
          position: day.places.length,
        })
        .expect(201);

      const stale = await request(server)
        .post(`/v1/trips/${tripId}/days/day-1/places`)
        .set('Authorization', auth(owner.token))
        .send({
          expectedVersion: day.version,
          name: 'Stop 4',
          position: day.places.length + 1,
        });

      const body = expectError(stale, 409, 'ITINERARY_VERSION_CONFLICT');
      expect(body.currentVersion).toBe(day.version + 1);
    });

    it('rejects a profile write with a stale version', async () => {
      const profile = await request(server)
        .get('/v1/profile')
        .set('Authorization', auth(member.token))
        .expect(200);
      const version = bodyOf<ProfileBody>(profile).version;

      await request(server)
        .put('/v1/profile')
        .set('Authorization', auth(member.token))
        .send({ displayName: 'Matrix Member', expectedVersion: version })
        .expect(200);

      const stale = await request(server)
        .put('/v1/profile')
        .set('Authorization', auth(member.token))
        .send({ displayName: 'Matrix Member 2', expectedVersion: version });

      expectError(stale, 409, 'PROFILE_CONFLICT');
    });

    it('rejects a friendship accept with a stale revision', async () => {
      const sent = await request(server)
        .post(`/v1/friends/${friendB.id}`)
        .set('Authorization', auth(friendA.token))
        .expect(200);
      expect(bodyOf<FriendBody>(sent).status).toBe('outgoing');

      const stale = await request(server)
        .post(`/v1/friends/${friendA.id}/accept`)
        .set('Authorization', auth(friendB.token))
        .send({ revision: 'stale-revision' });

      expectError(stale, 409, 'FRIEND_CHANGED');
    });
  });

  describe('400 for malformed input', () => {
    it('rejects a reorder that misses a stop', async () => {
      const trip = await readTrip(owner.token);
      const day = trip.days[0];
      const response = await request(server)
        .post(`/v1/trips/${tripId}/days/day-1/places/order`)
        .set('Authorization', auth(owner.token))
        .send({
          placeIds: [day.places[0].id],
          expectedVersion: day.version,
        });

      expectError(response, 400, 'PLACE_ORDER_MISMATCH');
    });

    it('rejects duplicate ids in a reorder', async () => {
      const trip = await readTrip(owner.token);
      const day = trip.days[0];
      const repeated = day.places[0].id;
      const response = await request(server)
        .post(`/v1/trips/${tripId}/days/day-1/places/order`)
        .set('Authorization', auth(owner.token))
        .send({
          placeIds: [repeated, repeated],
          expectedVersion: day.version,
        });

      expectError(response, 400, 'VALIDATION_FAILED');
    });

    it('rejects an empty display name', async () => {
      const response = await request(server)
        .put('/v1/profile')
        .set('Authorization', auth(owner.token))
        .send({ displayName: '   ' });

      expectError(response, 400, 'INVALID_DISPLAY_NAME');
    });

    it('rejects a malformed birthday', async () => {
      const profile = await request(server)
        .get('/v1/profile')
        .set('Authorization', auth(owner.token))
        .expect(200);
      const response = await request(server)
        .put('/v1/profile')
        .set('Authorization', auth(owner.token))
        .send({
          displayName: 'Matrix Owner',
          birthday: '2026-02-30',
          expectedVersion: bodyOf<ProfileBody>(profile).version,
        });

      expectError(response, 400, 'INVALID_BIRTHDAY');
    });
  });

  describe('memories', () => {
    it('lets a member add a note', async () => {
      const response = await request(server)
        .post(`/v1/trips/${tripId}/memories`)
        .set('Authorization', auth(member.token))
        .send({ id: memoryId, kind: 'note', text: 'Matrix memory' })
        .expect(200);
      const body = bodyOf<MemoryBody>(response);

      expect(body.id).toBe(memoryId);
      expect(body.isYou).toBe(true);
      expect(body.canDelete).toBe(true);
    });

    it('blocks another member from deleting it', async () => {
      const response = await request(server)
        .delete(`/v1/trips/${tripId}/memories/${memoryId}`)
        .set('Authorization', auth(editor.token));

      expectError(response, 403, 'MEMORY_DELETE_FORBIDDEN');
    });

    it('lets the owner delete any memory', async () => {
      await request(server)
        .delete(`/v1/trips/${tripId}/memories/${memoryId}`)
        .set('Authorization', auth(owner.token))
        .expect(204);
    });
  });

  describe('428 without If-Match', () => {
    it('requires the version header before deleting a trip', async () => {
      const disposable = `matrix-disposable-${stamp}`;
      await createTrip(owner.token, disposable);

      const missing = await request(server)
        .delete(`/v1/trips/${disposable}`)
        .set('Authorization', auth(owner.token));
      expectError(missing, 428, 'IF_MATCH_REQUIRED');

      await request(server)
        .delete(`/v1/trips/${disposable}`)
        .set('Authorization', auth(owner.token))
        .set('If-Match', '"1"')
        .expect(204);

      await request(server)
        .get(`/v1/trips/${disposable}`)
        .set('Authorization', auth(owner.token))
        .expect(404);
    });
  });
});
