export type MediaConfig = {
  endpoint: string;
  publicEndpoint: string;
  region: string;
  bucket: string;
  accessKeyId: string;
  secretAccessKey: string;
  rabbitUrl: string;
  queue: string;
  deadLetterQueue: string;
};

export type MongoConfig = {
  uri: string;
  database: string | null;
};

export type JwtConfig = {
  issuer: string;
  audience: string;
  signingKey: string;
  accessTokenMinutes: number;
  refreshTokenDays: number;
};

export type PlacesQuotaConfig = {
  autocompleteDailyCap: number;
  detailsDailyCap: number;
  nearbyDailyCap: number;
  photoDailyCap: number;
};

export type PlacesConfig = {
  apiKey: string;
  regionCode: string;
  languageCode: string;
  quota: PlacesQuotaConfig;
};

export type MailConfig = {
  resendApiKey: string;
  from: string;
  appBaseUrl: string;
  resetTokenTtlMinutes: number;
  smtpHost?: string;
  smtpPort?: number;
  smtpSecure?: boolean;
  smtpUser?: string;
  smtpPass?: string;
};

export type KafkaConfig = {
  bootstrapServers: string;
  impressionsTopic: string;
  interactionsTopic: string;
  userContextTopic: string;
};

export type RealtimeConfig = {
  exchange: string;
  enabled: boolean;
};

export type QueuesConfig = {
  durableAsyncEnabled: boolean;
  notificationsQueue: string;
  notificationsDlq: string;
  emailQueue: string;
  emailDlq: string;
};

export type ObservabilityConfig = {
  appVersion: string;
  sentryDsn: string;
  sentryEnvironment: string;
  jsonLogs: boolean;
};

export type SecurityConfig = {
  bookingEncryptionKey: string;
};

export type AppConfig = {
  port: number;
  corsOrigin: string | null;
  cookieSecure: boolean;
  cookieSameSite: 'lax' | 'strict' | 'none';
  mongo: MongoConfig;
  jwt: JwtConfig;
  media: MediaConfig;
  places: PlacesConfig;
  mail: MailConfig;
  kafka: KafkaConfig;
  realtime: RealtimeConfig;
  queues: QueuesConfig;
  observability: ObservabilityConfig;
  security: SecurityConfig;
};

export const configuration = (): AppConfig => ({
  port: Number(process.env.PORT ?? 5003),
  corsOrigin: process.env.CORS_ORIGIN ?? null,
  cookieSecure: process.env.COOKIE_SECURE === 'true',
  cookieSameSite:
    process.env.COOKIE_SAME_SITE === 'none' ||
    process.env.COOKIE_SAME_SITE === 'strict'
      ? process.env.COOKIE_SAME_SITE
      : 'lax',
  mongo: {
    uri: process.env.MONGODB_URI ?? '',
    database: process.env.MONGODB_DB ?? null,
  },
  jwt: {
    issuer: process.env.JWT_ISSUER ?? 'travelbag-api',
    audience: process.env.JWT_AUDIENCE ?? 'travelbag-app',
    signingKey: process.env.JWT_SIGNING_KEY ?? '',
    accessTokenMinutes: Number(process.env.ACCESS_TOKEN_MINUTES ?? 15),
    refreshTokenDays: Number(process.env.REFRESH_TOKEN_DAYS ?? 7),
  },
  media: {
    endpoint: process.env.R2_ENDPOINT ?? '',
    publicEndpoint:
      process.env.R2_PUBLIC_ENDPOINT ?? process.env.R2_ENDPOINT ?? '',
    region: process.env.R2_REGION ?? 'us-east-1',
    bucket: process.env.R2_BUCKET ?? '',
    accessKeyId: process.env.R2_ACCESS_KEY_ID ?? '',
    secretAccessKey: process.env.R2_SECRET_ACCESS_KEY ?? '',
    rabbitUrl:
      process.env.RABBITMQ_URL ?? 'amqp://travelbag:travelbag@localhost:5672',
    queue: process.env.MEDIA_QUEUE ?? 'travelbag.media',
    deadLetterQueue: process.env.MEDIA_DLQ ?? 'travelbag.media.failed',
  },
  places: {
    apiKey: process.env.GOOGLE_PLACES_API_KEY ?? '',
    regionCode: process.env.GOOGLE_PLACES_REGION_CODE ?? 'VN',
    languageCode: process.env.GOOGLE_PLACES_LANGUAGE_CODE ?? 'vi',
    quota: {
      autocompleteDailyCap: Number(
        process.env.GOOGLE_DAILY_CAP_AUTOCOMPLETE ?? 500,
      ),
      detailsDailyCap: Number(process.env.GOOGLE_DAILY_CAP_DETAILS ?? 300),
      nearbyDailyCap: Number(process.env.GOOGLE_DAILY_CAP_NEARBY ?? 200),
      photoDailyCap: Number(process.env.GOOGLE_DAILY_CAP_PHOTO ?? 300),
    },
  },
  mail: {
    resendApiKey: process.env.RESEND_API_KEY ?? '',
    from: process.env.MAIL_FROM ?? 'TravelBag <no-reply@travelbag.app>',
    appBaseUrl: process.env.APP_BASE_URL ?? 'http://localhost:5173',
    resetTokenTtlMinutes: Number(process.env.PASSWORD_RESET_TTL_MINUTES ?? 15),
    smtpHost: process.env.SMTP_HOST ?? 'smtp.gmail.com',
    smtpPort: Number(process.env.SMTP_PORT ?? 465),
    smtpSecure: process.env.SMTP_SECURE
      ? process.env.SMTP_SECURE === 'true'
      : Number(process.env.SMTP_PORT ?? 465) === 465,
    smtpUser: process.env.SMTP_USER ?? '',
    smtpPass: process.env.SMTP_PASS ?? '',
  },
  kafka: {
    bootstrapServers: process.env.KAFKA_BOOTSTRAP_SERVERS ?? '',
    impressionsTopic:
      process.env.KAFKA_IMPRESSIONS_TOPIC ?? 'feed-impressions.v1',
    interactionsTopic:
      process.env.KAFKA_INTERACTIONS_TOPIC ?? 'feed-interactions.v1',
    userContextTopic: process.env.KAFKA_USER_CONTEXT_TOPIC ?? 'user-context.v1',
  },
  realtime: {
    exchange: process.env.REALTIME_EXCHANGE ?? 'travelbag.realtime',
    enabled: process.env.NODE_ENV !== 'test',
  },
  queues: {
    durableAsyncEnabled:
      process.env.RABBITMQ_DURABLE_QUEUES === 'true' &&
      process.env.NODE_ENV !== 'test',
    notificationsQueue:
      process.env.NOTIFICATIONS_QUEUE ?? 'travelbag.notifications',
    notificationsDlq:
      process.env.NOTIFICATIONS_DLQ ?? 'travelbag.notifications.failed',
    emailQueue: process.env.EMAIL_QUEUE ?? 'travelbag.emails',
    emailDlq: process.env.EMAIL_DLQ ?? 'travelbag.emails.failed',
  },
  observability: {
    appVersion:
      process.env.APP_VERSION ??
      process.env.RAILWAY_GIT_COMMIT_SHA?.slice(0, 7) ??
      '1.0.0',
    sentryDsn: process.env.SENTRY_DSN ?? '',
    sentryEnvironment:
      process.env.SENTRY_ENVIRONMENT ?? process.env.NODE_ENV ?? 'development',
    jsonLogs:
      process.env.JSON_LOGS !== 'false' && process.env.NODE_ENV !== 'test',
  },
  security: {
    bookingEncryptionKey: process.env.BOOKING_ENCRYPTION_KEY ?? '',
  },
});
