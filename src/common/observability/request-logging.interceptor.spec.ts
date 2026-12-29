import type { ExecutionContext } from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import { lastValueFrom, of } from 'rxjs';
import { RequestLoggingInterceptor } from './request-logging.interceptor';

describe('RequestLoggingInterceptor', () => {
  it('propagates X-Request-Id, sets X-App-Version, and writes structured JSON logs', async () => {
    const config = {
      get: () => ({
        appVersion: '1.2.3',
        sentryDsn: '',
        sentryEnvironment: 'production',
        jsonLogs: true,
      }),
    } as unknown as ConfigService;

    const interceptor = new RequestLoggingInterceptor(config);
    const headers: Record<string, string> = {};
    const writeSpy = jest
      .spyOn(process.stdout, 'write')
      .mockImplementation(() => true);

    const context = {
      getType: () => 'http',
      switchToHttp: () => ({
        getRequest: () => ({
          method: 'GET',
          baseUrl: '/v1',
          path: '/v1/trips',
          route: { path: '/trips' },
          headers: { 'x-request-id': 'req-custom-42' },
          user: { id: 'u1' },
        }),
        getResponse: () => ({
          statusCode: 200,
          setHeader: (key: string, value: string) => {
            headers[key] = value;
          },
        }),
      }),
    } as unknown as ExecutionContext;

    try {
      await lastValueFrom(
        interceptor.intercept(context, { handle: () => of({ ok: true }) }),
      );

      expect(headers['X-Request-Id']).toBe('req-custom-42');
      expect(headers['X-App-Version']).toBe('1.2.3');
      expect(writeSpy).toHaveBeenCalledTimes(1);

      const line = String(writeSpy.mock.calls[0][0]);
      const parsed = JSON.parse(line) as Record<string, unknown>;
      expect(parsed).toMatchObject({
        level: 'info',
        requestId: 'req-custom-42',
        method: 'GET',
        route: '/v1/trips',
        statusCode: 200,
        userId: 'u1',
        appVersion: '1.2.3',
      });
    } finally {
      writeSpy.mockRestore();
    }
  });

  it('logs the final statusCode on response finish when an error filter overrides the status', async () => {
    const config = {
      get: () => ({
        appVersion: '2.0.1',
        sentryDsn: '',
        sentryEnvironment: 'production',
        jsonLogs: true,
      }),
    } as unknown as ConfigService;

    const interceptor = new RequestLoggingInterceptor(config);
    const writeSpy = jest
      .spyOn(process.stdout, 'write')
      .mockImplementation(() => true);

    let finishHandler: (() => void) | undefined;
    const response = {
      statusCode: 201,
      setHeader: jest.fn(),
      once: (event: string, listener: () => void) => {
        if (event === 'finish') {
          finishHandler = listener;
        }
      },
    };

    const context = {
      getType: () => 'http',
      switchToHttp: () => ({
        getRequest: () => ({
          method: 'POST',
          baseUrl: '/v1',
          path: '/v1/trips/t1/days/day-1/places',
          route: { path: '/trips/:tripId/days/:dayId/places' },
          headers: {},
          user: { id: 'u1' },
        }),
        getResponse: () => response,
      }),
    } as unknown as ExecutionContext;

    try {
      await lastValueFrom(
        interceptor.intercept(context, { handle: () => of({ ok: true }) }),
      );
      expect(writeSpy).not.toHaveBeenCalled();

      response.statusCode = 409;
      finishHandler?.();

      expect(writeSpy).toHaveBeenCalledTimes(1);
      const parsed = JSON.parse(String(writeSpy.mock.calls[0][0])) as Record<
        string,
        unknown
      >;
      expect(parsed).toMatchObject({
        level: 'warn',
        statusCode: 409,
        method: 'POST',
        appVersion: '2.0.1',
      });
    } finally {
      writeSpy.mockRestore();
    }
  });
});
