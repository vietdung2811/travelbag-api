import { Injectable } from '@nestjs/common';
import { FriendsRepository } from '../friends/friends.repository';
import {
  CommunityItinerariesResponseDto,
  PostResponseDto,
} from './dto/social-response.dto';
import { SocialRepository } from './social.repository';
import { SocialService } from './social.service';

const FRIEND_LIMIT = 4;
const POPULAR_LIMIT = 4;
const POPULAR_WINDOW_MS = 90 * 24 * 60 * 60 * 1000;

@Injectable()
export class CommunityItinerariesService {
  constructor(
    private readonly posts: SocialRepository,
    private readonly friends: FriendsRepository,
    private readonly social: SocialService,
  ) {}

  async list(userId: string): Promise<CommunityItinerariesResponseDto> {
    const friendships = await this.friends.listForUser(userId);
    const friendIds = [
      ...new Set(
        friendships
          .filter((item) => item.accepted)
          .map((item) => (item.fromId === userId ? item.toId : item.fromId)),
      ),
    ];

    const since = new Date(Date.now() - POPULAR_WINDOW_MS);
    const [friendPosts, popularPosts] = await Promise.all([
      this.posts.findCommunityByAuthors(friendIds, FRIEND_LIMIT),
      this.posts.findCommunityPopular(
        since,
        [userId, ...friendIds],
        POPULAR_LIMIT,
      ),
    ]);

    const ids: string[] = [
      ...new Set([
        ...friendPosts.map((post) => String(post.id)),
        ...popularPosts.map((post) => post.id),
      ]),
    ];

    if (ids.length === 0) {
      return { friends: [], popular: [] };
    }

    const hydrated = await this.social.getFeedPosts(userId, ids);
    const byId = new Map(hydrated.map((post) => [post.id, post]));

    const pick = (rows: Array<{ id?: unknown }>): PostResponseDto[] =>
      rows
        .map((row) => byId.get(String(row.id)))
        .filter((item): item is PostResponseDto => item !== undefined);

    return {
      friends: pick(friendPosts),
      popular: pick(popularPosts),
    };
  }
}
