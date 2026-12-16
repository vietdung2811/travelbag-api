import { FriendsRepository } from '../friends/friends.repository';
import { CommunityItinerariesService } from './community-itineraries.service';
import { PostResponseDto } from './dto/social-response.dto';
import { SocialRepository } from './social.repository';
import { SocialService } from './social.service';

describe('CommunityItinerariesService', () => {
  const USER = '665f1c2b9a1e4b0000000001';
  const FRIEND = '665f1c2b9a1e4b0000000002';
  const PENDING = '665f1c2b9a1e4b0000000003';

  it('fetches accepted friends and popular posts excluding self and friends', async () => {
    const findCommunityByAuthors = jest
      .fn()
      .mockResolvedValue([{ id: 'post_friend_1' }]);
    const findCommunityPopular = jest
      .fn()
      .mockResolvedValue([{ id: 'post_popular_1' }]);
    const posts = {
      findCommunityByAuthors,
      findCommunityPopular,
    } as unknown as SocialRepository;

    const friends = {
      listForUser: jest.fn().mockResolvedValue([
        { fromId: USER, toId: FRIEND, accepted: true },
        { fromId: PENDING, toId: USER, accepted: false },
      ]),
    } as unknown as FriendsRepository;

    const social = {
      getFeedPosts: jest
        .fn()
        .mockResolvedValue([
          { id: 'post_friend_1' } as PostResponseDto,
          { id: 'post_popular_1' } as PostResponseDto,
        ]),
    } as unknown as SocialService;

    const service = new CommunityItinerariesService(posts, friends, social);
    const result = await service.list(USER);

    expect(findCommunityByAuthors).toHaveBeenCalledWith([FRIEND], 4);
    expect(findCommunityPopular).toHaveBeenCalledWith(
      expect.any(Date),
      [USER, FRIEND],
      4,
    );
    expect(result.friends.map((p) => p.id)).toEqual(['post_friend_1']);
    expect(result.popular.map((p) => p.id)).toEqual(['post_popular_1']);
  });
});
