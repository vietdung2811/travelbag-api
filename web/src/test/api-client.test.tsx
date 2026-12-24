import { afterEach, describe, expect, it, vi } from 'vitest';
import {
  ApiClientError,
  apiRequest,
  setAccessToken,
  setSessionExpiredHandler,
} from '../lib/api-client';

const jsonResponse = (status: number, body: unknown) =>
  new Response(JSON.stringify(body), {
    status,
    headers: { 'Content-Type': 'application/json' },
  });

describe('api-client', () => {
  afterEach(() => {
    vi.restoreAllMocks();
    setAccessToken(null);
    setSessionExpiredHandler(null);
  });

  it('deduplicates concurrent 401 refresh calls and retries requests with the rotated token', async () => {
    setAccessToken('expired-token');
    let refreshCount = 0;

    vi.spyOn(globalThis, 'fetch').mockImplementation(async (input, init) => {
      const url = String(input);
      if (url.endsWith('/v1/auth/refresh')) {
        refreshCount += 1;
        return jsonResponse(200, {
          user: { id: 'u1', email: 'a@travelbag.app' },
          accessToken: 'fresh-token',
          accessTokenExpiresAt: new Date(Date.now() + 900_000).toISOString(),
        });
      }

      const headers = (init?.headers ?? {}) as Record<string, string>;
      if (headers.Authorization === 'Bearer fresh-token') {
        return jsonResponse(200, { ok: true, url });
      }
      return jsonResponse(401, {
        code: 'UNAUTHORIZED',
        message: 'Token expired.',
      });
    });

    const [first, second] = await Promise.all([
      apiRequest<{ ok: boolean }>('/v1/trips/summaries'),
      apiRequest<{ ok: boolean }>('/v1/trips/trip-1'),
    ]);

    expect(first.ok).toBe(true);
    expect(second.ok).toBe(true);
    expect(refreshCount).toBe(1);
  });

  it('throws ApiClientError with domain code and currentVersion on 409', async () => {
    setAccessToken('valid-token');
    vi.spyOn(globalThis, 'fetch').mockResolvedValue(
      jsonResponse(409, {
        code: 'ITINERARY_VERSION_CONFLICT',
        message: 'The day changed.',
        currentVersion: 4,
      }),
    );

    await expect(
      apiRequest('/v1/trips/t1/days/d1/places', { method: 'POST', body: {} }),
    ).rejects.toSatisfy(
      (err: unknown) =>
        err instanceof ApiClientError &&
        err.status === 409 &&
        err.code === 'ITINERARY_VERSION_CONFLICT' &&
        err.currentVersion === 4,
    );
  });

  it('disables browser HTTP caching on API requests with cache no-store', async () => {
    setAccessToken('valid-token');
    const fetchSpy = vi
      .spyOn(globalThis, 'fetch')
      .mockResolvedValue(jsonResponse(200, { id: 't1', version: 1 }));

    await apiRequest('/v1/trips/t1');

    expect(fetchSpy).toHaveBeenCalledWith(
      '/v1/trips/t1',
      expect.objectContaining({
        method: 'GET',
        credentials: 'include',
        cache: 'no-store',
      }),
    );
  });
});
