import type { ExecutionContext } from '@nestjs/common';
import { lastValueFrom, of } from 'rxjs';
import { EtagInterceptor } from './etag.interceptor';

const createHttpContext = (initialHeaders: Record<string, string> = {}) => {
  const headers: Record<string, string> = { ...initialHeaders };
  const context = {
    getType: () => 'http',
    switchToHttp: () => ({
      getResponse: () => ({
        headersSent: false,
        getHeader: (key: string) => headers[key],
        setHeader: (key: string, value: string) => {
          headers[key] = value;
        },
      }),
    }),
  } as unknown as ExecutionContext;
  return { context, headers };
};

describe('EtagInterceptor', () => {
  const interceptor = new EtagInterceptor();

  it('sets Cache-Control no-store by default and composes ETag from trip and day versions', async () => {
    const first = createHttpContext();
    await lastValueFrom(
      interceptor.intercept(first.context, {
        handle: () =>
          of({
            id: 'trip-1',
            version: 1,
            days: [
              { id: 'day-1', version: 1, places: [] },
              { id: 'day-2', version: 1, places: [] },
            ],
          }),
      }),
    );

    expect(first.headers['Cache-Control']).toBe('no-store');
    expect(first.headers.ETag).toBe('"1-d1.1"');

    const second = createHttpContext();
    await lastValueFrom(
      interceptor.intercept(second.context, {
        handle: () =>
          of({
            id: 'trip-1',
            version: 1,
            days: [
              { id: 'day-1', version: 2, places: [{ id: 'p1' }] },
              { id: 'day-2', version: 1, places: [] },
            ],
          }),
      }),
    );

    expect(second.headers['Cache-Control']).toBe('no-store');
    expect(second.headers.ETag).toBe('"1-d2.1"');
    expect(second.headers.ETag).not.toBe(first.headers.ETag);
  });

  it('preserves explicit Cache-Control headers and emits plain version ETag for non-trip payloads', async () => {
    const { context, headers } = createHttpContext({
      'Cache-Control': 'private, max-age=3600',
    });

    await lastValueFrom(
      interceptor.intercept(context, {
        handle: () => of({ id: 'day-1', version: 4 }),
      }),
    );

    expect(headers['Cache-Control']).toBe('private, max-age=3600');
    expect(headers.ETag).toBe('"4"');
  });
});
