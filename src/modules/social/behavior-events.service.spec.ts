import { ApiError } from '../../common/errors/api-error';
import { BehaviorEventsPublisher } from './behavior-events.publisher';
import { BehaviorEventsService } from './behavior-events.service';

const USER = '665f1c2b9a1e4b0000000001';
const EVENT_1 = '550e8400-e29b-41d4-a716-446655440001';
const EVENT_2 = '550e8400-e29b-41d4-a716-446655440002';

const expectApiError = (
  promise: Promise<unknown>,
  status: number,
  code: string,
) => expect(promise).rejects.toMatchObject<Partial<ApiError>>({ status, code });

describe('BehaviorEventsService', () => {
  it('validates batch size and item constraints', async () => {
    const publisher = {
      publish: jest.fn().mockResolvedValue(undefined),
    } as unknown as BehaviorEventsPublisher;
    const service = new BehaviorEventsService(publisher);

    await expectApiError(
      service.ingestBatch(USER, { events: [] }),
      400,
      'INVALID_EVENT_BATCH',
    );

    await expectApiError(
      service.ingestBatch(USER, {
        events: [
          {
            eventId: EVENT_1,
            type: 'post_impression',
            postId: 'post_dalat_01',
            occurredAt: new Date().toISOString(),
            filter: 'recent',
          },
        ],
      }),
      400,
      'INVALID_FEED_EVENT',
    );

    await expectApiError(
      service.ingestBatch(USER, {
        events: [
          {
            eventId: EVENT_1,
            type: 'post_open',
            postId: 'post_dalat_01',
            occurredAt: new Date().toISOString(),
            filter: 'recent',
            durationMs: 1200,
          },
        ],
      }),
      400,
      'INVALID_FEED_EVENT',
    );
  });

  it('publishes valid telemetry batch and maps Kafka outage to 503', async () => {
    const publish = jest.fn().mockResolvedValue(undefined);
    const service = new BehaviorEventsService({
      publish,
    } as unknown as BehaviorEventsPublisher);
    const now = new Date().toISOString();

    const accepted = await service.ingestBatch(USER, {
      events: [
        {
          eventId: EVENT_1,
          type: 'post_impression',
          postId: 'post_dalat_01',
          occurredAt: now,
          filter: 'recent',
          position: 0,
        },
        {
          eventId: EVENT_2,
          type: 'post_dwell',
          postId: 'post_dalat_01',
          occurredAt: now,
          filter: 'recent',
          durationMs: 4200,
        },
      ],
    });

    expect(accepted).toEqual({ accepted: 2 });
    expect(publish).toHaveBeenCalledTimes(2);

    publish.mockRejectedValueOnce(new Error('broker offline'));
    await expectApiError(
      service.ingestBatch(USER, {
        events: [
          {
            eventId: EVENT_1,
            type: 'post_open',
            postId: 'post_dalat_01',
            occurredAt: now,
            filter: 'saved',
          },
        ],
      }),
      503,
      'EVENT_PUBLISH_UNAVAILABLE',
    );
  });
});
