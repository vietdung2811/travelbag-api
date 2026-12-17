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
        { path: 'health/kafka', method: RequestMethod.GET },
        { path: 'metrics', method: RequestMethod.GET },
        { path: 'v1/health', method: RequestMethod.GET },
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
});
