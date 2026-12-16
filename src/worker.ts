import { Logger } from '@nestjs/common';
import { NestFactory } from '@nestjs/core';
import { AppModule } from './app.module';
import { MediaProcessor } from './modules/media/media.processor';
import { MediaQueue } from './modules/media/media.queue';

const logger = new Logger('worker');

async function bootstrap(): Promise<void> {
  const context = await NestFactory.createApplicationContext(AppModule, {
    logger: ['error', 'warn', 'log'],
  });
  const queue = context.get(MediaQueue);
  const processor = context.get(MediaProcessor);
  const stop = new AbortController();

  process.on('SIGINT', () => stop.abort());
  process.on('SIGTERM', () => stop.abort());

  logger.log('Media worker is listening');
  await queue.consume((job) => processor.process(job), stop.signal);
  await context.close();
  logger.log('Media worker stopped');
}

void bootstrap().catch((error: unknown) => {
  logger.error(error instanceof Error ? error.message : String(error));
  process.exit(1);
});
