import type { ConfirmChannel, ConsumeMessage } from 'amqplib';
import { DurableQueueClient } from './durable-queue';

describe('DurableQueueClient', () => {
  const buildChannel = () => ({
    sendToQueue: jest.fn(),
    waitForConfirms: jest.fn().mockResolvedValue(undefined),
    ack: jest.fn(),
    nack: jest.fn(),
  });

  const invokeHandle = <T>(
    client: DurableQueueClient<T>,
    channel: ConfirmChannel,
    message: ConsumeMessage,
    handler: (payload: T, attempt: number) => Promise<void>,
  ): Promise<void> =>
    (
      client as unknown as {
        handleMessage: (
          ch: ConfirmChannel,
          msg: ConsumeMessage,
          fn: (payload: T, attempt: number) => Promise<void>,
        ) => Promise<void>;
      }
    ).handleMessage(channel, message, handler);

  it('acks on success, retries on transient error, and moves to DLQ after maxAttempts', async () => {
    const client = new DurableQueueClient<{ id: string }>({
      rabbitUrl: 'amqp://localhost:5672',
      queue: 'travelbag.notifications',
      deadLetterQueue: 'travelbag.notifications.failed',
      maxAttempts: 3,
      loggerName: 'TestDurableQueue',
    });

    const channel = buildChannel();
    const okMsg = {
      content: Buffer.from(JSON.stringify({ id: 'n1' })),
      properties: { headers: { 'x-attempts': 0 } },
    } as unknown as ConsumeMessage;

    await invokeHandle(
      client,
      channel as unknown as ConfirmChannel,
      okMsg,
      () => Promise.resolve(),
    );
    expect(channel.ack).toHaveBeenCalledWith(okMsg);
    expect(channel.sendToQueue).not.toHaveBeenCalled();

    const retryMsg = {
      content: Buffer.from(JSON.stringify({ id: 'n2' })),
      properties: { headers: { 'x-attempts': 1 } },
    } as unknown as ConsumeMessage;

    await invokeHandle(
      client,
      channel as unknown as ConfirmChannel,
      retryMsg,
      () => Promise.reject(new Error('temporary outage')),
    );
    expect(channel.sendToQueue).toHaveBeenCalledWith(
      'travelbag.notifications.retry',
      retryMsg.content,
      expect.objectContaining({
        persistent: true,
        headers: { 'x-attempts': 2 },
      }),
    );
    expect(channel.ack).toHaveBeenCalledWith(retryMsg);

    const dlqMsg = {
      content: Buffer.from(JSON.stringify({ id: 'n3' })),
      properties: { headers: { 'x-attempts': 2 } },
    } as unknown as ConsumeMessage;

    await invokeHandle(
      client,
      channel as unknown as ConfirmChannel,
      dlqMsg,
      () => Promise.reject(new Error('permanent failure')),
    );
    const dlqCall = channel.sendToQueue.mock.calls.at(-1) as [
      string,
      Buffer,
      { persistent: boolean; headers: Record<string, unknown> },
    ];
    expect(dlqCall[0]).toBe('travelbag.notifications.failed');
    expect(dlqCall[1]).toBe(dlqMsg.content);
    expect(dlqCall[2].persistent).toBe(true);
    expect(dlqCall[2].headers).toEqual({
      'x-attempts': 3,
      'x-last-error': 'permanent failure',
    });
    expect(channel.ack).toHaveBeenCalledWith(dlqMsg);
  });
});
