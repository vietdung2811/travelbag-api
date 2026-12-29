import type { Server } from 'node:http';
import {
  INestApplication,
  RequestMethod,
  ValidationPipe,
} from '@nestjs/common';
import { Test } from '@nestjs/testing';
import cookieParser from 'cookie-parser';
import request from 'supertest';
import { AppModule } from '../src/app.module';
import { PasswordResetMailer } from '../src/modules/auth/password-reset-mailer.service';

type ErrorBody = { code: string };
type HealthBody = { status: string; checks?: { mongodb: string } };
type KafkaHealthBody = { status: string; kafka: string };
type LoginBody = { accessToken: string; user: { id: string } };
type FeedBody = { items: unknown[]; nextCursor: string | null };
type PublicProfileBody = { isBlocked: boolean };

const bodyOf = <T>(response: { body: unknown }): T => response.body as T;

const describeWithDatabase =
  process.env.E2E_DATABASE === '1' ? describe : describe.skip;

describeWithDatabase('HTTP (e2e)', () => {
  let app: INestApplication;
  let server: Server;

  beforeAll(async () => {
    const moduleRef = await Test.createTestingModule({
      imports: [AppModule],
    }).compile();
    app = moduleRef.createNestApplication();
    app.use(cookieParser());
    app.setGlobalPrefix('v1', {
      exclude: [
        { path: 'health', method: RequestMethod.GET },
        { path: 'health/ready', method: RequestMethod.GET },
        { path: 'health/kafka', method: RequestMethod.GET },
        { path: 'metrics', method: RequestMethod.GET },
        { path: 'v1/health', method: RequestMethod.GET },
        { path: 'v1/health/ready', method: RequestMethod.GET },
        { path: 'v1/health/kafka', method: RequestMethod.GET },
      ],
    });
    app.useGlobalPipes(
      new ValidationPipe({
        whitelist: true,
        forbidNonWhitelisted: true,
        transform: true,
      }),
    );
    await app.init();
    server = app.getHttpServer() as Server;
  });

  afterAll(async () => {
    await app?.close();
  });

  it('serves health, kafka health and prometheus metrics without a token', async () => {
    const rootHealth = await request(server).get('/health').expect(200);
    expect(bodyOf<HealthBody>(rootHealth).status).toBe('ok');
    expect(bodyOf<HealthBody>(rootHealth).checks?.mongodb).toBe('up');

    const v1Health = await request(server).get('/v1/health').expect(200);
    expect(bodyOf<HealthBody>(v1Health).status).toBe('ok');

    const ready = await request(server).get('/health/ready').expect(200);
    expect(bodyOf<{ status: string }>(ready).status).toBe('ready');
    expect(ready.headers['x-request-id']).toBeTruthy();
    expect(ready.headers['x-app-version']).toBeTruthy();

    const kafkaHealth = await request(server).get('/health/kafka').expect(200);
    expect(['disabled', 'ok']).toContain(
      bodyOf<KafkaHealthBody>(kafkaHealth).status,
    );

    const metrics = await request(server).get('/metrics').expect(200);
    expect(metrics.text).toContain('travelbag_http_requests_total');
  });

  it('rejects trip listing without a token', async () => {
    const response = await request(server).get('/v1/trips').expect(401);
    expect(bodyOf<ErrorBody>(response).code).toBe('UNAUTHORIZED');
  });

  it('registers, logs in and lists an empty trip list', async () => {
    const email = `e2e-${Date.now()}@travelbag.app`;

    await request(server)
      .post('/v1/auth/register')
      .send({ email, password: 'matkhau123' })
      .expect(201);

    const login = await request(server)
      .post('/v1/auth/login')
      .send({ email, password: 'matkhau123' })
      .expect(200);

    const trips = await request(server)
      .get('/v1/trips')
      .set('Authorization', `Bearer ${bodyOf<LoginBody>(login).accessToken}`)
      .expect(200);

    expect(trips.body).toEqual([]);
  });

  it('hides a trip from a non-member with 404', async () => {
    const email = `e2e-outsider-${Date.now()}@travelbag.app`;

    await request(server)
      .post('/v1/auth/register')
      .send({ email, password: 'matkhau123' })
      .expect(201);
    const login = await request(server)
      .post('/v1/auth/login')
      .send({ email, password: 'matkhau123' })
      .expect(200);

    const response = await request(server)
      .get('/v1/trips/does-not-exist')
      .set('Authorization', `Bearer ${bodyOf<LoginBody>(login).accessToken}`)
      .expect(404);

    expect(bodyOf<ErrorBody>(response).code).toBe('TRIP_NOT_FOUND');
  });

  it('supports social feeds, community itineraries, and blocking an author', async () => {
    const stamp = Date.now();
    const regA = await request(server)
      .post('/v1/auth/register')
      .send({
        email: `social-a-${stamp}@travelbag.app`,
        password: 'matkhau123',
      })
      .expect(201);
    const regB = await request(server)
      .post('/v1/auth/register')
      .send({
        email: `social-b-${stamp}@travelbag.app`,
        password: 'matkhau123',
      })
      .expect(201);

    const tokenA = bodyOf<LoginBody>(regA).accessToken;
    const idB = bodyOf<LoginBody>(regB).user.id;

    const feed = await request(server)
      .get('/v1/social/posts?filter=recent')
      .set('Authorization', `Bearer ${tokenA}`)
      .expect(200);
    expect(Array.isArray(bodyOf<FeedBody>(feed).items)).toBe(true);

    const profilePosts = await request(server)
      .get(`/v1/profiles/${idB}/posts`)
      .set('Authorization', `Bearer ${tokenA}`)
      .expect(200);
    expect(bodyOf<FeedBody>(profilePosts).items).toEqual([]);

    await request(server)
      .get('/v1/social/community/itineraries')
      .set('Authorization', `Bearer ${tokenA}`)
      .expect(200);

    await request(server)
      .put(`/v1/social/users/${idB}/block`)
      .set('Authorization', `Bearer ${tokenA}`)
      .send({ active: true })
      .expect(204);

    const blockedProfile = await request(server)
      .get(`/v1/profiles/${idB}`)
      .set('Authorization', `Bearer ${tokenA}`)
      .expect(200);
    expect(bodyOf<PublicProfileBody>(blockedProfile).isBlocked).toBe(true);

    await request(server)
      .put(`/v1/social/users/${idB}/block`)
      .set('Authorization', `Bearer ${tokenA}`)
      .send({ active: false })
      .expect(204);
  });

  it('supports forgot-password, single-use reset-password and revokes existing refresh sessions', async () => {
    const email = `reset-${Date.now()}@travelbag.app`;
    const mailer = app.get(PasswordResetMailer);
    let capturedResetUrl = '';
    const sendSpy = jest
      .spyOn(mailer, 'sendResetLink')
      .mockImplementation((_to, url) => {
        capturedResetUrl = url;
        return Promise.resolve();
      });

    try {
      const registered = await request(server)
        .post('/v1/auth/register')
        .send({ email, password: 'old-password-1' })
        .expect(201);
      const refreshCookies = registered.headers['set-cookie'];

      await request(server)
        .post('/v1/auth/forgot-password')
        .send({ email: 'nobody@travelbag.app' })
        .expect(202);
      expect(capturedResetUrl).toBe('');

      await request(server)
        .post('/v1/auth/forgot-password')
        .send({ email })
        .expect(202);
      const token = new URL(capturedResetUrl).searchParams.get('token') ?? '';
      expect(token.length).toBeGreaterThanOrEqual(32);

      await request(server)
        .post('/v1/auth/reset-password')
        .send({ token, newPassword: 'new-password-2' })
        .expect(200);

      await request(server)
        .post('/v1/auth/reset-password')
        .send({ token, newPassword: 'new-password-3' })
        .expect(400);

      await request(server)
        .post('/v1/auth/refresh')
        .set('Cookie', refreshCookies)
        .expect(401);

      await request(server)
        .post('/v1/auth/login')
        .send({ email, password: 'old-password-1' })
        .expect(401);

      await request(server)
        .post('/v1/auth/login')
        .send({ email, password: 'new-password-2' })
        .expect(200);
    } finally {
      sendSpy.mockRestore();
    }
  });

  it('enforces checklist permission matrix and optimistic locking across owner and member', async () => {
    const suffix = Date.now();
    const ownerEmail = `chk-owner-${suffix}@travelbag.app`;
    const memberEmail = `chk-member-${suffix}@travelbag.app`;

    const ownerAuth = await request(server)
      .post('/v1/auth/register')
      .send({ email: ownerEmail, password: 'password123' })
      .expect(201);
    const ownerToken = bodyOf<LoginBody>(ownerAuth).accessToken;

    const memberAuth = await request(server)
      .post('/v1/auth/register')
      .send({ email: memberEmail, password: 'password123' })
      .expect(201);
    const memberToken = bodyOf<LoginBody>(memberAuth).accessToken;
    const memberId = bodyOf<LoginBody>(memberAuth).user.id;

    const tripRes = await request(server)
      .post('/v1/trips')
      .set('Authorization', `Bearer ${ownerToken}`)
      .send({
        id: `chk-trip-${suffix}`,
        name: 'Checklist E2E Trip',
        startDate: '2026-12-20',
        numberOfDays: 1,
        days: [
          {
            id: 'day-1',
            dayNumber: 1,
            date: '2026-12-20',
            places: [],
          },
        ],
      })
      .expect(201);
    const tripId = bodyOf<{ id: string }>(tripRes).id;

    await request(server)
      .post(`/v1/trips/${tripId}/members`)
      .set('Authorization', `Bearer ${ownerToken}`)
      .send({ email: memberEmail, role: 'member' })
      .expect(201);

    await request(server)
      .post(`/v1/trips/${tripId}/checklist`)
      .set('Authorization', `Bearer ${memberToken}`)
      .send({ title: 'Should fail' })
      .expect(403);

    const assignedRes = await request(server)
      .post(`/v1/trips/${tripId}/checklist`)
      .set('Authorization', `Bearer ${ownerToken}`)
      .send({
        title: 'Sạc dự phòng',
        category: 'shared',
        quantity: 2,
        assigneeId: memberId,
      })
      .expect(201);
    const assignedItem = bodyOf<{ id: string; version: number }>(assignedRes);

    const unassignedRes = await request(server)
      .post(`/v1/trips/${tripId}/checklist`)
      .set('Authorization', `Bearer ${ownerToken}`)
      .send({
        title: 'Bản đồ giấy',
        category: 'documents',
      })
      .expect(201);
    const unassignedItem = bodyOf<{ id: string; version: number }>(
      unassignedRes,
    );

    const unauthCheck = await request(server)
      .patch(`/v1/trips/${tripId}/checklist/${unassignedItem.id}`)
      .set('Authorization', `Bearer ${memberToken}`)
      .send({ checked: true, expectedVersion: unassignedItem.version })
      .expect(403);
    expect(bodyOf<ErrorBody>(unauthCheck).code).toBe(
      'CHECKLIST_ASSIGNEE_REQUIRED',
    );

    const forbiddenEdit = await request(server)
      .patch(`/v1/trips/${tripId}/checklist/${assignedItem.id}`)
      .set('Authorization', `Bearer ${memberToken}`)
      .send({ title: 'Đổi tên', expectedVersion: assignedItem.version })
      .expect(403);
    expect(bodyOf<ErrorBody>(forbiddenEdit).code).toBe('TRIP_EDIT_FORBIDDEN');

    const checkedRes = await request(server)
      .patch(`/v1/trips/${tripId}/checklist/${assignedItem.id}`)
      .set('Authorization', `Bearer ${memberToken}`)
      .send({ checked: true, expectedVersion: assignedItem.version })
      .expect(200);
    expect(bodyOf<{ checked: boolean; version: number }>(checkedRes)).toEqual(
      expect.objectContaining({ checked: true, version: 2 }),
    );

    const conflictRes = await request(server)
      .patch(`/v1/trips/${tripId}/checklist/${assignedItem.id}`)
      .set('Authorization', `Bearer ${ownerToken}`)
      .send({ checked: false, expectedVersion: 1 })
      .expect(409);
    expect(bodyOf<ErrorBody>(conflictRes).code).toBe(
      'CHECKLIST_VERSION_CONFLICT',
    );

    await request(server)
      .delete(`/v1/trips/${tripId}/checklist/${assignedItem.id}`)
      .set('Authorization', `Bearer ${memberToken}`)
      .expect(403);

    await request(server)
      .delete(`/v1/trips/${tripId}/checklist/${assignedItem.id}`)
      .set('Authorization', `Bearer ${ownerToken}`)
      .expect(204);
  });

  it('enforces expense permissions, exact integer splits, and min-cash-flow settlement', async () => {
    const suffix = Date.now();
    const ownerEmail = `exp-owner-${suffix}@travelbag.app`;
    const memberEmail = `exp-member-${suffix}@travelbag.app`;

    const ownerAuth = await request(server)
      .post('/v1/auth/register')
      .send({ email: ownerEmail, password: 'password123' })
      .expect(201);
    const ownerToken = bodyOf<LoginBody>(ownerAuth).accessToken;
    const ownerId = bodyOf<LoginBody>(ownerAuth).user.id;

    const memberAuth = await request(server)
      .post('/v1/auth/register')
      .send({ email: memberEmail, password: 'password123' })
      .expect(201);
    const memberToken = bodyOf<LoginBody>(memberAuth).accessToken;
    const memberId = bodyOf<LoginBody>(memberAuth).user.id;

    const tripId = `exp-trip-${suffix}`;
    await request(server)
      .post('/v1/trips')
      .set('Authorization', `Bearer ${ownerToken}`)
      .send({
        id: tripId,
        name: 'Expense E2E Trip',
        startDate: '2026-12-20',
        numberOfDays: 1,
        days: [
          {
            id: 'day-1',
            dayNumber: 1,
            date: '2026-12-20',
            places: [],
          },
        ],
      })
      .expect(201);

    await request(server)
      .post(`/v1/trips/${tripId}/members`)
      .set('Authorization', `Bearer ${ownerToken}`)
      .send({ email: memberEmail, role: 'member' })
      .expect(201);

    const wrongPayer = await request(server)
      .post(`/v1/trips/${tripId}/expenses`)
      .set('Authorization', `Bearer ${memberToken}`)
      .send({
        title: 'Invalid payer',
        amountMinor: 100_000,
        paidBy: ownerId,
        splitType: 'equal',
        splits: [{ userId: ownerId }, { userId: memberId }],
        expenseDate: '2026-12-20',
      })
      .expect(403);
    expect(bodyOf<ErrorBody>(wrongPayer).code).toBe('EXPENSE_PAYER_MISMATCH');

    const mismatchExact = await request(server)
      .post(`/v1/trips/${tripId}/expenses`)
      .set('Authorization', `Bearer ${ownerToken}`)
      .send({
        title: 'Mismatch exact',
        amountMinor: 100_000,
        paidBy: ownerId,
        splitType: 'exact',
        splits: [
          { userId: ownerId, amountMinor: 60_000 },
          { userId: memberId, amountMinor: 30_000 },
        ],
        expenseDate: '2026-12-20',
      })
      .expect(400);
    expect(bodyOf<ErrorBody>(mismatchExact).code).toBe(
      'EXPENSE_SPLIT_MISMATCH',
    );

    const ownerExpRes = await request(server)
      .post(`/v1/trips/${tripId}/expenses`)
      .set('Authorization', `Bearer ${ownerToken}`)
      .send({
        title: 'Homestay',
        amountMinor: 300_000,
        paidBy: ownerId,
        splitType: 'equal',
        splits: [{ userId: ownerId }, { userId: memberId }],
        expenseDate: '2026-12-20',
      })
      .expect(201);
    const ownerExp = bodyOf<{ id: string; version: number }>(ownerExpRes);

    const memberExpRes = await request(server)
      .post(`/v1/trips/${tripId}/expenses`)
      .set('Authorization', `Bearer ${memberToken}`)
      .send({
        title: 'Cà phê',
        amountMinor: 100_000,
        paidBy: memberId,
        splitType: 'equal',
        splits: [{ userId: ownerId }, { userId: memberId }],
        expenseDate: '2026-12-20',
      })
      .expect(201);
    const memberExp = bodyOf<{ id: string }>(memberExpRes);

    await request(server)
      .delete(`/v1/trips/${tripId}/expenses/${ownerExp.id}`)
      .set('Authorization', `Bearer ${memberToken}`)
      .expect(403);

    const summaryBefore = await request(server)
      .get(`/v1/trips/${tripId}/expenses/summary`)
      .set('Authorization', `Bearer ${memberToken}`)
      .expect(200);
    expect(
      bodyOf<{
        totalSpentMinor: number;
        transfers: Array<{
          fromUserId: string;
          toUserId: string;
          amountMinor: number;
        }>;
      }>(summaryBefore),
    ).toEqual(
      expect.objectContaining({
        totalSpentMinor: 400_000,
        transfers: [
          expect.objectContaining({
            fromUserId: memberId,
            toUserId: ownerId,
            amountMinor: 100_000,
          }),
        ],
      }),
    );

    await request(server)
      .post(`/v1/trips/${tripId}/settlements`)
      .set('Authorization', `Bearer ${memberToken}`)
      .send({
        fromUserId: memberId,
        toUserId: ownerId,
        amountMinor: 100_000,
      })
      .expect(201);

    const summaryAfter = await request(server)
      .get(`/v1/trips/${tripId}/expenses/summary`)
      .set('Authorization', `Bearer ${ownerToken}`)
      .expect(200);
    expect(bodyOf<{ transfers: unknown[] }>(summaryAfter).transfers).toEqual(
      [],
    );

    await request(server)
      .delete(`/v1/trips/${tripId}/expenses/${memberExp.id}`)
      .set('Authorization', `Bearer ${memberToken}`)
      .expect(204);
  });

  it('supports chronological place auto-insert, day finalize/unfinalize, paginated history and revision restore', async () => {
    const suffix = Date.now();
    const ownerEmail = `fin-owner-${suffix}@travelbag.app`;
    const editorEmail = `fin-editor-${suffix}@travelbag.app`;

    const ownerAuth = await request(server)
      .post('/v1/auth/register')
      .send({ email: ownerEmail, password: 'password123' })
      .expect(201);
    const ownerToken = bodyOf<LoginBody>(ownerAuth).accessToken;

    const editorAuth = await request(server)
      .post('/v1/auth/register')
      .send({ email: editorEmail, password: 'password123' })
      .expect(201);
    const editorToken = bodyOf<LoginBody>(editorAuth).accessToken;

    const tripId = `fin-trip-${suffix}`;
    await request(server)
      .post('/v1/trips')
      .set('Authorization', `Bearer ${ownerToken}`)
      .send({
        id: tripId,
        name: 'Finalize & History E2E Trip',
        startDate: '2026-12-20',
        numberOfDays: 1,
        days: [
          {
            id: 'day-1',
            dayNumber: 1,
            date: '2026-12-20',
            places: [],
          },
        ],
      })
      .expect(201);

    await request(server)
      .post(`/v1/trips/${tripId}/members`)
      .set('Authorization', `Bearer ${ownerToken}`)
      .send({ email: editorEmail, role: 'editor' })
      .expect(201);

    const afternoonDayRes = await request(server)
      .post(`/v1/trips/${tripId}/days/day-1/places`)
      .set('Authorization', `Bearer ${ownerToken}`)
      .send({
        name: 'Đồi chè Cầu Đất',
        startTime: '14:00',
        endTime: '16:00',
        expectedVersion: 1,
      })
      .expect(201);
    const dayAfterFirst = bodyOf<{
      version: number;
      places: Array<{ id: string; name: string }>;
    }>(afternoonDayRes);
    expect(dayAfterFirst.places.map((p) => p.name)).toEqual([
      'Đồi chè Cầu Đất',
    ]);

    const morningDayRes = await request(server)
      .post(`/v1/trips/${tripId}/days/day-1/places`)
      .set('Authorization', `Bearer ${ownerToken}`)
      .send({
        name: 'Bánh căn sáng',
        startTime: '08:00',
        endTime: '09:00',
        expectedVersion: dayAfterFirst.version,
      })
      .expect(201);
    const dayAfterSecond = bodyOf<{
      version: number;
      places: Array<{ id: string; name: string }>;
    }>(morningDayRes);
    expect(dayAfterSecond.places.map((p) => p.name)).toEqual([
      'Bánh căn sáng',
      'Đồi chè Cầu Đất',
    ]);

    const finalizedRes = await request(server)
      .post(`/v1/trips/${tripId}/days/day-1/finalize`)
      .set('Authorization', `Bearer ${editorToken}`)
      .send({ expectedVersion: dayAfterSecond.version })
      .expect(200);
    const finalizedDay = bodyOf<{
      version: number;
      isFinalized: boolean;
    }>(finalizedRes);
    expect(finalizedDay.isFinalized).toBe(true);

    const lockedAdd = await request(server)
      .post(`/v1/trips/${tripId}/days/day-1/places`)
      .set('Authorization', `Bearer ${ownerToken}`)
      .send({
        name: 'Quán tối',
        expectedVersion: finalizedDay.version,
      })
      .expect(409);
    expect(bodyOf<ErrorBody>(lockedAdd).code).toBe('DAY_FINALIZED');

    await request(server)
      .post(`/v1/trips/${tripId}/days/day-1/unfinalize`)
      .set('Authorization', `Bearer ${editorToken}`)
      .send({ expectedVersion: finalizedDay.version })
      .expect(403);

    const unfinalizedRes = await request(server)
      .post(`/v1/trips/${tripId}/days/day-1/unfinalize`)
      .set('Authorization', `Bearer ${ownerToken}`)
      .send({ expectedVersion: finalizedDay.version })
      .expect(200);
    const unfinalizedDay = bodyOf<{ version: number; isFinalized: boolean }>(
      unfinalizedRes,
    );
    expect(unfinalizedDay.isFinalized).toBe(false);

    const historyRes = await request(server)
      .get(`/v1/trips/${tripId}/days/day-1/history?page=1&limit=2`)
      .set('Authorization', `Bearer ${ownerToken}`)
      .expect(200);
    const historyPage = bodyOf<{
      items: Array<{ version: number; action: string }>;
      page: number;
      limit: number;
      total: number;
      totalPages: number;
    }>(historyRes);
    expect(historyPage.page).toBe(1);
    expect(historyPage.limit).toBe(2);
    expect(historyPage.items).toHaveLength(2);
    expect(historyPage.total).toBeGreaterThanOrEqual(4);
    expect(historyPage.totalPages).toBeGreaterThanOrEqual(2);

    const restoredRes = await request(server)
      .post(
        `/v1/trips/${tripId}/days/day-1/history/${dayAfterFirst.version}/restore`,
      )
      .set('Authorization', `Bearer ${ownerToken}`)
      .send({ expectedVersion: unfinalizedDay.version })
      .expect(200);
    expect(
      bodyOf<{ places: Array<{ name: string }> }>(restoredRes).places.map(
        (p) => p.name,
      ),
    ).toEqual(['Đồi chè Cầu Đất']);
  });

  it('enforces owner approval mode, group voting on proposals, and atomic owner approval', async () => {
    const suffix = Date.now();
    const ownerEmail = `prop-owner-${suffix}@travelbag.app`;
    const editorEmail = `prop-editor-${suffix}@travelbag.app`;
    const memberEmail = `prop-member-${suffix}@travelbag.app`;

    const ownerToken = bodyOf<LoginBody>(
      await request(server)
        .post('/v1/auth/register')
        .send({ email: ownerEmail, password: 'password123' })
        .expect(201),
    ).accessToken;
    const editorToken = bodyOf<LoginBody>(
      await request(server)
        .post('/v1/auth/register')
        .send({ email: editorEmail, password: 'password123' })
        .expect(201),
    ).accessToken;
    const memberToken = bodyOf<LoginBody>(
      await request(server)
        .post('/v1/auth/register')
        .send({ email: memberEmail, password: 'password123' })
        .expect(201),
    ).accessToken;

    const tripId = `prop-trip-${suffix}`;
    await request(server)
      .post('/v1/trips')
      .set('Authorization', `Bearer ${ownerToken}`)
      .send({
        id: tripId,
        name: 'Approval Mode E2E Trip',
        startDate: '2026-12-20',
        numberOfDays: 1,
        requireApproval: true,
        days: [
          {
            id: 'day-1',
            dayNumber: 1,
            date: '2026-12-20',
            places: [],
          },
        ],
      })
      .expect(201);

    await request(server)
      .post(`/v1/trips/${tripId}/members`)
      .set('Authorization', `Bearer ${ownerToken}`)
      .send({ email: editorEmail, role: 'editor' })
      .expect(201);
    await request(server)
      .post(`/v1/trips/${tripId}/members`)
      .set('Authorization', `Bearer ${ownerToken}`)
      .send({ email: memberEmail, role: 'member' })
      .expect(201);

    const directBlocked = await request(server)
      .post(`/v1/trips/${tripId}/days/day-1/places`)
      .set('Authorization', `Bearer ${editorToken}`)
      .send({ name: 'Không được sửa thẳng', expectedVersion: 1 })
      .expect(403);
    expect(bodyOf<ErrorBody>(directBlocked).code).toBe('APPROVAL_REQUIRED');

    const proposalRes = await request(server)
      .post(`/v1/trips/${tripId}/days/day-1/proposals`)
      .set('Authorization', `Bearer ${editorToken}`)
      .send({
        action: 'place_added',
        payload: {
          name: 'Hồ Tuyền Lâm',
          startTime: '09:30',
          endTime: '11:00',
        },
        reason: 'Cảnh đẹp buổi sáng',
        baseVersion: 1,
      })
      .expect(201);
    const proposal = bodyOf<{ id: string; upVotes: number; status: string }>(
      proposalRes,
    );
    expect(proposal.status).toBe('pending');
    expect(proposal.upVotes).toBe(1);

    const votedRes = await request(server)
      .put(`/v1/trips/${tripId}/days/day-1/proposals/${proposal.id}/vote`)
      .set('Authorization', `Bearer ${memberToken}`)
      .send({ value: 'up' })
      .expect(200);
    expect(
      bodyOf<{ upVotes: number; approvalPercent: number }>(votedRes),
    ).toEqual(expect.objectContaining({ upVotes: 2, approvalPercent: 100 }));

    await request(server)
      .post(`/v1/trips/${tripId}/days/day-1/proposals/${proposal.id}/approve`)
      .set('Authorization', `Bearer ${editorToken}`)
      .send({})
      .expect(403);

    const approvedRes = await request(server)
      .post(`/v1/trips/${tripId}/days/day-1/proposals/${proposal.id}/approve`)
      .set('Authorization', `Bearer ${ownerToken}`)
      .send({ reviewNote: 'Chốt luôn!' })
      .expect(200);
    const approved = bodyOf<{
      proposal: { status: string };
      day: { places: Array<{ name: string; startTime: string | null }> };
    }>(approvedRes);
    expect(approved.proposal.status).toBe('approved');
    expect(approved.day.places).toEqual([
      expect.objectContaining({ name: 'Hồ Tuyền Lâm', startTime: '09:30' }),
    ]);
  });

  it('supports album collections, inline description editing, and sorting in trip memories', async () => {
    const suffix = Date.now();
    const ownerEmail = `mem-owner-${suffix}@travelbag.app`;

    const ownerToken = bodyOf<LoginBody>(
      await request(server)
        .post('/v1/auth/register')
        .send({ email: ownerEmail, password: 'password123' })
        .expect(201),
    ).accessToken;

    const tripId = `mem-trip-${suffix}`;
    await request(server)
      .post('/v1/trips')
      .set('Authorization', `Bearer ${ownerToken}`)
      .send({
        id: tripId,
        name: 'Memories Collection E2E Trip',
        startDate: '2026-12-20',
        numberOfDays: 1,
        days: [
          {
            id: 'day-1',
            dayNumber: 1,
            date: '2026-12-20',
            places: [],
          },
        ],
      })
      .expect(201);

    const firstId = `mem_a_${suffix}`;
    const secondId = `mem_b_${suffix}`;

    await request(server)
      .post(`/v1/trips/${tripId}/memories`)
      .set('Authorization', `Bearer ${ownerToken}`)
      .send({
        id: firstId,
        kind: 'note',
        text: 'Hoàng hôn Đà Lạt',
        collectionId: 'col_sunset',
        collectionTitle: 'Hoàng hôn Đà Lạt',
      })
      .expect(200);

    await request(server)
      .post(`/v1/trips/${tripId}/memories`)
      .set('Authorization', `Bearer ${ownerToken}`)
      .send({
        id: secondId,
        kind: 'note',
        text: 'Hoàng hôn Đà Lạt',
        collectionId: 'col_sunset',
        collectionTitle: 'Hoàng hôn Đà Lạt',
      })
      .expect(200);

    const patchedRes = await request(server)
      .patch(`/v1/trips/${tripId}/memories/${firstId}`)
      .set('Authorization', `Bearer ${ownerToken}`)
      .send({
        text: 'Góc chụp đồi thông',
        collectionTitle: 'Album Hoàng Hôn',
      })
      .expect(200);
    expect(
      bodyOf<{ text: string; collectionTitle: string }>(patchedRes),
    ).toEqual(
      expect.objectContaining({
        text: 'Góc chụp đồi thông',
        collectionTitle: 'Album Hoàng Hôn',
      }),
    );

    const sortedRes = await request(server)
      .get(`/v1/trips/${tripId}/memories?sort=oldest&collectionId=col_sunset`)
      .set('Authorization', `Bearer ${ownerToken}`)
      .expect(200);
    const items =
      bodyOf<Array<{ id: string; collectionId: string }>>(sortedRes);
    expect(items).toHaveLength(2);
    expect(items[0].id).toBe(firstId);
    expect(items[1].id).toBe(secondId);
  });
});
