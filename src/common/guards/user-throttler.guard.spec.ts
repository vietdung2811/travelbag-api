import { ExecutionContext } from '@nestjs/common';
import { Reflector } from '@nestjs/core';
import { ThrottlerStorage } from '@nestjs/throttler';
import { UserThrottlerGuard } from './user-throttler.guard';

class TestThrottlerGuard extends UserThrottlerGuard {
  public tracker(req: Record<string, unknown>): Promise<string> {
    return this.getTracker(req);
  }

  public reject(context: ExecutionContext): Promise<void> {
    return this.throwThrottlingException(context);
  }
}

const makeContext = (path: string): ExecutionContext =>
  ({
    switchToHttp: () => ({
      getRequest: () => ({ path, originalUrl: path }),
    }),
  }) as unknown as ExecutionContext;

describe('UserThrottlerGuard', () => {
  const guard = new TestThrottlerGuard(
    { throttlers: [] },
    {} as ThrottlerStorage,
    new Reflector(),
  );

  it('tracks authenticated user id first and falls back to ip', async () => {
    await expect(
      guard.tracker({ user: { id: 'user-1' }, ip: '127.0.0.1' }),
    ).resolves.toBe('user-1');
    await expect(guard.tracker({ ip: '10.0.0.1' })).resolves.toBe('10.0.0.1');
    await expect(guard.tracker({})).resolves.toBe('anonymous');
  });

  it('returns PHOTO_UPLOAD_RATE_LIMITED on media upload paths and RATE_LIMITED elsewhere', async () => {
    await expect(
      guard.reject(makeContext('/v1/media/uploads')),
    ).rejects.toMatchObject({
      status: 429,
      code: 'PHOTO_UPLOAD_RATE_LIMITED',
    });

    await expect(
      guard.reject(makeContext('/v1/places/autocomplete')),
    ).rejects.toMatchObject({
      status: 429,
      code: 'PLACE_SEARCH_RATE_LIMITED',
    });

    await expect(
      guard.reject(makeContext('/v1/auth/login')),
    ).rejects.toMatchObject({
      status: 429,
      code: 'AUTH_RATE_LIMITED',
    });

    await expect(
      guard.reject(makeContext('/v1/trips/t1/invitation')),
    ).rejects.toMatchObject({
      status: 429,
      code: 'RATE_LIMITED',
    });
  });
});
