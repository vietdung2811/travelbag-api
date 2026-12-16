import { ConfigService } from '@nestjs/config';
import type { Channel, ConsumeMessage } from 'amqplib';
import { MediaQueue } from './media.queue';

const createQueue = (): MediaQueue => {
  const config = {
    getOrThrow: () => ({
      endpoint: '',
      bucket: '',
      accessKeyId: '',
      secretAccessKey: '',
      rabbitUrl: 'amqp://localhost:5672',
      queue: 'travelbag.media',
      deadLetterQueue: 'travelbag.media.failed',
    }),
  } as unknown as ConfigService;

  return new MediaQueue(config);
};

const invokeHandle = (
  queue: MediaQueue,
  channel: Channel,
  message: ConsumeMessage,
  handler: (job: { mediaId: string; ownerId: string }) => Promise<string>,
): Promise<void> =>
  (
    queue as unknown as {
      handle: (
        ch: Channel,
        msg: ConsumeMessage,
        fn: (job: { mediaId: string; ownerId: string }) => Promise<string>,
      ) => Promise<void>;
    }
  ).handle(channel, message, handler);

describe('MediaQueue', () => {
  const buildChannel = () => ({
    sendToQueue: jest.fn(),
    ack: jest.fn(),
    nack: jest.fn(),
  });

  const payload = Buffer.from(
    JSON.stringify({ mediaId: 'a.jpg', ownerId: 'u1' }),
  );
  const message = { content: payload } as unknown as ConsumeMessage;

  it('acknowledges completed jobs without re-enqueueing', async () => {
    const queue = createQueue();
    const channel = buildChannel();

    await invokeHandle(queue, channel as unknown as Channel, message, () =>
      Promise.resolve('done'),
    );

    expect(channel.sendToQueue).not.toHaveBeenCalled();
    expect(channel.ack).toHaveBeenCalledWith(message);
  });

  it('routes retryable jobs to the delayed retry queue and acks the original', async () => {
    const queue = createQueue();
    const channel = buildChannel();

    await invokeHandle(queue, channel as unknown as Channel, message, () =>
      Promise.resolve('retry'),
    );

    expect(channel.sendToQueue).toHaveBeenCalledWith(
      'travelbag.media.retry',
      payload,
      { persistent: true },
    );
    expect(channel.ack).toHaveBeenCalledWith(message);
  });

  it('routes permanently failed jobs to the dead-letter queue and acks the original', async () => {
    const queue = createQueue();
    const channel = buildChannel();

    await invokeHandle(queue, channel as unknown as Channel, message, () =>
      Promise.resolve('failed'),
    );

    expect(channel.sendToQueue).toHaveBeenCalledWith(
      'travelbag.media.failed',
      payload,
      { persistent: true },
    );
    expect(channel.ack).toHaveBeenCalledWith(message);
  });

  it('discards malformed JSON payloads without requeueing', async () => {
    const queue = createQueue();
    const channel = buildChannel();
    const invalid = {
      content: Buffer.from('{not-json'),
    } as unknown as ConsumeMessage;

    await invokeHandle(queue, channel as unknown as Channel, invalid, () =>
      Promise.resolve('done'),
    );

    expect(channel.nack).toHaveBeenCalledWith(invalid, false, false);
    expect(channel.ack).not.toHaveBeenCalled();
  });
});
