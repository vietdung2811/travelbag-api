import { Injectable } from '@nestjs/common';
import { ApiError } from '../../common/errors/api-error';
import {
  BEHAVIOR_EVENT_TYPES,
  BehaviorEvent,
  BehaviorEventsPublisher,
  BehaviorEventType,
} from './behavior-events.publisher';
import { BatchBehaviorEventsDto } from './dto/social.dto';
import { AcceptedBatchResponseDto } from './dto/social-response.dto';

const POST_ID_PATTERN = /^[a-zA-Z0-9_-]{8,100}$/;
const UUID_PATTERN =
  /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;
const TELEMETRY_TYPES = new Set<string>([
  BEHAVIOR_EVENT_TYPES.PostImpression,
  BEHAVIOR_EVENT_TYPES.PostOpen,
  BEHAVIOR_EVENT_TYPES.PostDwell,
]);
const VALID_FILTERS = new Set(['recent', 'saved', 'mine']);
const SEVEN_DAYS_MS = 7 * 24 * 60 * 60 * 1000;
const FIVE_MINUTES_MS = 5 * 60 * 1000;
const MAX_DURATION_MS = 3_600_000;

const validAttribution = (
  value: string | null | undefined,
  maxLength: number,
): boolean =>
  value === undefined ||
  value === null ||
  (value.trim().length > 0 && value.length <= maxLength);

@Injectable()
export class BehaviorEventsService {
  constructor(private readonly publisher: BehaviorEventsPublisher) {}

  async ingestBatch(
    userId: string,
    input: BatchBehaviorEventsDto,
  ): Promise<AcceptedBatchResponseDto> {
    const events = input.events;
    if (!Array.isArray(events) || events.length < 1 || events.length > 100) {
      throw new ApiError(
        400,
        'INVALID_EVENT_BATCH',
        'Send between 1 and 100 events.',
      );
    }

    const nowMs = Date.now();
    const nowIso = new Date(nowMs).toISOString();
    const seenIds = new Set<string>();
    const messages: BehaviorEvent[] = [];

    for (let index = 0; index < events.length; index += 1) {
      const item = events[index];
      const eventId = item?.eventId ?? '';
      const lowerId = eventId.toLowerCase();
      const occurredAtMs = item?.occurredAt ? Date.parse(item.occurredAt) : NaN;
      const position = item?.position ?? null;
      const durationMs = item?.durationMs ?? null;

      const valid =
        Boolean(item) &&
        UUID_PATTERN.test(eventId) &&
        !seenIds.has(lowerId) &&
        typeof item.type === 'string' &&
        TELEMETRY_TYPES.has(item.type) &&
        typeof item.postId === 'string' &&
        POST_ID_PATTERN.test(item.postId) &&
        typeof item.filter === 'string' &&
        VALID_FILTERS.has(item.filter) &&
        validAttribution(item.recommendationRequestId, 128) &&
        validAttribution(item.impressionId, 128) &&
        validAttribution(item.rankingVersion, 64) &&
        validAttribution(item.surface, 64) &&
        !Number.isNaN(occurredAtMs) &&
        occurredAtMs >= nowMs - SEVEN_DAYS_MS &&
        occurredAtMs <= nowMs + FIVE_MINUTES_MS &&
        (position === null ||
          (Number.isInteger(position) && position >= 0 && position <= 9999)) &&
        (item.type !== BEHAVIOR_EVENT_TYPES.PostImpression ||
          position !== null) &&
        (item.type === BEHAVIOR_EVENT_TYPES.PostDwell
          ? durationMs !== null &&
            Number.isFinite(durationMs) &&
            durationMs >= 0 &&
            durationMs <= MAX_DURATION_MS
          : durationMs === null);

      if (!valid) {
        throw new ApiError(
          400,
          'INVALID_FEED_EVENT',
          'A feed event is invalid.',
          {
            [`events[${index}]`]: [
              'Check eventId, type, postId, filter, time, position, durationMs and attribution lengths.',
            ],
          },
        );
      }

      seenIds.add(lowerId);
      messages.push({
        eventId,
        type: item.type as BehaviorEventType,
        actorUserId: userId,
        occurredAt: new Date(occurredAtMs).toISOString(),
        receivedAt: nowIso,
        postId: item.postId,
        filter: item.filter,
        position,
        durationMs,
        recommendationRequestId: item.recommendationRequestId ?? null,
        impressionId: item.impressionId ?? null,
        rankingVersion: item.rankingVersion ?? null,
        surface: item.surface ?? null,
        schemaVersion: 1,
      });
    }

    try {
      await Promise.all(
        messages.map((message) => this.publisher.publish(message)),
      );
    } catch {
      throw new ApiError(
        503,
        'EVENT_PUBLISH_UNAVAILABLE',
        'Feed events could not all be confirmed. Retry the batch with the same event IDs.',
      );
    }

    return { accepted: events.length };
  }
}
