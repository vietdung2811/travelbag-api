import { ApiError } from '../../common/errors/api-error';
import { UsersRepository } from '../users/users.repository';
import {
  BEHAVIOR_EVENT_TYPES,
  BehaviorEventsPublisher,
} from './behavior-events.publisher';
import { SocialSafetyRepository } from './social-safety.repository';
import { SocialSafetyService } from './social-safety.service';
import { SocialRepository } from './social.repository';

const USER = '665f1c2b9a1e4b0000000001';
const AUTHOR = '665f1c2b9a1e4b0000000002';
const POST_ID = 'post_dalat_2026';
const REPORT_UUID = '550e8400-e29b-41d4-a716-446655440000';

const build = () => {
  const posts = { findById: jest.fn() } as unknown as SocialRepository;
  const safety = {
    setBlocked: jest.fn(),
    createReport: jest.fn(),
  } as unknown as SocialSafetyRepository;
  const users = { findById: jest.fn() } as unknown as UsersRepository;
  const events = {
    publishBestEffort: jest.fn().mockResolvedValue(undefined),
  } as unknown as BehaviorEventsPublisher;

  return {
    service: new SocialSafetyService(posts, safety, users, events),
    posts: posts as unknown as { findById: jest.Mock },
    safety: safety as unknown as {
      setBlocked: jest.Mock;
      createReport: jest.Mock;
    },
    users: users as unknown as { findById: jest.Mock },
    events: events as unknown as { publishBestEffort: jest.Mock },
  };
};

const expectApiError = (
  promise: Promise<unknown>,
  status: number,
  code: string,
) => expect(promise).rejects.toMatchObject<Partial<ApiError>>({ status, code });

describe('SocialSafetyService', () => {
  it('blocks self-blocking and missing accounts', async () => {
    const { service, users } = build();

    await expectApiError(
      service.setBlocked(USER, USER, true),
      400,
      'SELF_BLOCK',
    );
    users.findById.mockResolvedValue(null);
    await expectApiError(
      service.setBlocked(USER, AUTHOR, true),
      404,
      'USER_NOT_FOUND',
    );
  });

  it('publishes block_author event only when block state changes', async () => {
    const { service, users, safety, events } = build();
    users.findById.mockResolvedValue({
      _id: AUTHOR,
    });
    safety.setBlocked.mockResolvedValueOnce(true).mockResolvedValueOnce(false);

    await service.setBlocked(USER, AUTHOR, true);
    await service.setBlocked(USER, AUTHOR, true);

    expect(events.publishBestEffort).toHaveBeenCalledTimes(1);
    expect(events.publishBestEffort).toHaveBeenCalledWith(
      expect.objectContaining({
        type: BEHAVIOR_EVENT_TYPES.BlockAuthor,
        targetUserId: AUTHOR,
        active: true,
      }),
    );
  });

  it('validates reports and emits report event once per UUID', async () => {
    const { service, posts, safety, events } = build();

    await expectApiError(
      service.report(USER, POST_ID, { id: 'not-a-uuid', reason: 'spam' }),
      400,
      'INVALID_REPORT_ID',
    );
    await expectApiError(
      service.report(USER, POST_ID, { id: REPORT_UUID, reason: 'unknown' }),
      400,
      'INVALID_REPORT_REASON',
    );

    posts.findById.mockResolvedValueOnce(null);
    await expectApiError(
      service.report(USER, POST_ID, { id: REPORT_UUID, reason: 'spam' }),
      404,
      'POST_UNAVAILABLE',
    );

    posts.findById.mockResolvedValue({
      id: POST_ID,
      published: true,
    });
    safety.createReport
      .mockResolvedValueOnce(true)
      .mockResolvedValueOnce(false);

    await service.report(USER, POST_ID, { id: REPORT_UUID, reason: 'spam' });
    await service.report(USER, POST_ID, { id: REPORT_UUID, reason: 'spam' });

    expect(events.publishBestEffort).toHaveBeenCalledTimes(1);
    expect(events.publishBestEffort).toHaveBeenCalledWith(
      expect.objectContaining({
        eventId: REPORT_UUID,
        type: BEHAVIOR_EVENT_TYPES.Report,
        postId: POST_ID,
        reason: 'spam',
      }),
    );
  });
});
