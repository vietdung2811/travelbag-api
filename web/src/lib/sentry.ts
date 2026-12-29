type SentryModule = typeof import('@sentry/react');

let sentryEnabled = false;
let sentryPromise: Promise<SentryModule> | null = null;

export const initFrontendSentry = (): void => {
  const dsn = import.meta.env.VITE_SENTRY_DSN?.trim();
  if (!dsn) {
    return;
  }

  sentryEnabled = true;
  sentryPromise = import('@sentry/react').then((Sentry) => {
    Sentry.init({
      dsn,
      environment: import.meta.env.MODE,
      release: import.meta.env.VITE_APP_VERSION?.trim() || '1.0.0',
      tracesSampleRate: 0.1,
    });
    return Sentry;
  });
};

export const captureFrontendException = (
  error: unknown,
  context?: Record<string, unknown>,
): void => {
  if (!sentryEnabled || !sentryPromise) {
    return;
  }
  void sentryPromise.then((Sentry) => {
    Sentry.withScope((scope) => {
      if (context) {
        for (const [key, value] of Object.entries(context)) {
          scope.setExtra(key, value);
        }
      }
      Sentry.captureException(error);
    });
  });
};
