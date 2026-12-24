import { Logger } from '@nestjs/common';
import { NestFactory } from '@nestjs/core';
import { AppModule } from './app.module';
import { SentryService } from './common/observability/sentry.service';
import { EmailQueue } from './modules/auth/email.queue';
import { PasswordResetMailer } from './modules/auth/password-reset-mailer.service';
import { MediaProcessor } from './modules/media/media.processor';
import { MediaQueue } from './modules/media/media.queue';
import { NotificationsQueue } from './modules/notifications/notifications.queue';
import { NotificationsService } from './modules/notifications/notifications.service';

const logger = new Logger('worker');

async function bootstrap(): Promise<void> {
  const context = await NestFactory.createApplicationContext(AppModule, {
    logger: ['error', 'warn', 'log'],
  });
  const mediaQueue = context.get(MediaQueue);
  const mediaProcessor = context.get(MediaProcessor);
  const notificationsQueue = context.get(NotificationsQueue);
  const notificationsService = context.get(NotificationsService);
  const emailQueue = context.get(EmailQueue);
  const mailer = context.get(PasswordResetMailer);
  const sentry = context.get(SentryService);
  const stop = new AbortController();

  const shutdown = (signalName: string) => {
    logger.log(`Received ${signalName}, draining in-flight worker jobs`);
    stop.abort();
  };

  process.on('SIGINT', () => shutdown('SIGINT'));
  process.on('SIGTERM', () => shutdown('SIGTERM'));

  try {
    await mediaProcessor.recoverStuckJobs(mediaQueue);
  } catch (error) {
    logger.warn(
      `Startup stuck-media recovery skipped: ${error instanceof Error ? error.message : String(error)}`,
    );
  }

  logger.log('Background worker is listening (media, notifications, emails)');

  try {
    await Promise.all([
      mediaQueue.consume((job) => mediaProcessor.process(job), stop.signal),
      notificationsQueue.consume(async (job) => {
        await notificationsService.persist(job);
      }, stop.signal),
      emailQueue.consume(async (job) => {
        await mailer.deliverResetLink(
          job.toEmail,
          job.resetUrl,
          job.expiresInMinutes,
        );
      }, stop.signal),
    ]);
  } catch (error) {
    sentry.captureException(error, { component: 'worker' });
    await sentry.flush();
    throw error;
  }

  await context.close();
  logger.log('Background worker stopped cleanly');
}

void bootstrap().catch((error: unknown) => {
  logger.error(error instanceof Error ? error.message : String(error));
  process.exit(1);
});
