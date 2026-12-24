import { RequestMethod, ValidationPipe } from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import { NestFactory } from '@nestjs/core';
import type { NestExpressApplication } from '@nestjs/platform-express';
import { DocumentBuilder, SwaggerModule } from '@nestjs/swagger';
import cookieParser from 'cookie-parser';
import helmet from 'helmet';
import { join } from 'node:path';
import { AppModule } from './app.module';
import { ApiError } from './common/errors/api-error';
import { toFieldErrors } from './common/validation/field-errors';

async function bootstrap(): Promise<void> {
  const app = await NestFactory.create<NestExpressApplication>(AppModule);
  const config = app.get(ConfigService);

  app.enableShutdownHooks();
  app.use(
    helmet({
      contentSecurityPolicy: false,
      crossOriginResourcePolicy: { policy: 'cross-origin' },
    }),
  );
  app.use(cookieParser());
  app.useStaticAssets(join(process.cwd(), 'demo'), { prefix: '/demo/' });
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
  const rawOrigin = config.get<string | null>('corsOrigin');
  const origins = rawOrigin
    ? rawOrigin
        .split(',')
        .map((item) => item.trim())
        .filter((item) => item.length > 0)
    : [];
  app.enableCors({
    origin: origins.length > 0 ? origins : true,
    credentials: true,
  });
  app.useGlobalPipes(
    new ValidationPipe({
      whitelist: true,
      forbidNonWhitelisted: true,
      transform: true,
      exceptionFactory: (errors) =>
        new ApiError(
          400,
          'VALIDATION_FAILED',
          'The request is invalid.',
          toFieldErrors(errors),
        ),
    }),
  );

  const document = SwaggerModule.createDocument(
    app,
    new DocumentBuilder()
      .setTitle('TravelBag API')
      .setDescription('Collaborative trip planning API')
      .setVersion('1.0')
      .addBearerAuth({
        type: 'http',
        scheme: 'bearer',
        bearerFormat: 'JWT',
        description: 'Paste the accessToken returned by /v1/auth/login',
      })
      .addCookieAuth(
        'travelbag_refresh',
        {
          type: 'apiKey',
          in: 'cookie',
          description:
            'httpOnly refresh cookie set by login/register (path /v1/auth)',
        },
        'refresh-cookie',
      )
      .addTag('auth', 'Account, login and session refresh')
      .addTag('friends', 'Friend search, requests and relationships')
      .addTag('health', 'Liveness, MongoDB and Kafka readiness probes')
      .addTag('invitations', 'Public trip invitation preview and join')
      .addTag('itinerary', 'Per-day stops and reorder with optimistic locking')
      .addTag('media', 'Presigned photo uploads and signed delivery')
      .addTag('metrics', 'Prometheus metrics exposition')
      .addTag('notifications', 'In-app inbox and push device registration')
      .addTag('places', 'Google Places proxy, cache and suggestions')
      .addTag('profile', 'Private user profile settings')
      .addTag('profiles', 'Public user profiles and published recaps')
      .addTag(
        'social',
        'Published trip posts, engagement, community and safety',
      )
      .addTag('trip-invitations', 'Direct friend invitations into a trip')
      .addTag('trip-memories', 'Trip notes, check-ins, photos and reactions')
      .addTag('trip-sharing', 'Trip members, roles and shareable links')
      .addTag('trips', 'Trip planning; writes use optimistic versioning')
      .build(),
  );
  SwaggerModule.setup('docs', app, document, {
    jsonDocumentUrl: 'docs/json',
    customSiteTitle: 'TravelBag API docs',
    swaggerOptions: {
      persistAuthorization: true,
      withCredentials: true,
      displayRequestDuration: true,
      tagsSorter: 'alpha',
    },
  });

  await app.listen(config.get<number>('port') ?? 5003);
}

void bootstrap();
