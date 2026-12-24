import * as Sentry from '@sentry/react';

let sentryEnabled = false;

export const initFrontendSentry = (): void => {
  const dsn = import.meta.env.VITE_SENTRY_DSN?.trim();
  if (!dsn) {
    return;
  }

  Sentry.init({
    dsn,
    environment: import.meta.env.MODE,
    release: import.meta.env.VITE_APP_VERSION?.trim() || '1.0.0',
    tracesSampleRate: 0.1,
  });
  sentryEnabled = true;
};

export const captureFrontendException = (
  error: unknown,
  context?: Record<string, unknown>,
): void => {
  if (!sentryEnabled) {
    return;
  }
  Sentry.withScope((scope) => {
    if (context) {
      for (const [key, value] of Object.entries(context)) {
        scope.setExtra(key, value);
      }
    }
    Sentry.captureException(error);
  });
};
