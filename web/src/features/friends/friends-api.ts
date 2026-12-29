import { apiRequest } from '../../lib/api-client';
import type {
  FriendPerson,
  FriendsListResponse,
  FriendTripInvitation,
} from '../../types/api';

export const FRIENDS_QUERY_KEY = ['friends'] as const;
export const TRIP_INVITATIONS_QUERY_KEY = ['trip-invitations'] as const;

export const fetchFriendsApi = () =>
  apiRequest<FriendsListResponse>('/v1/friends');

export const searchFriendsByEmailApi = (email: string) =>
  apiRequest<FriendPerson[]>(
    `/v1/friends/search?email=${encodeURIComponent(email.trim())}`,
  );

export const sendFriendRequestApi = (otherId: string) =>
  apiRequest<FriendPerson>(`/v1/friends/${encodeURIComponent(otherId)}`, {
    method: 'POST',
  });

export const acceptFriendRequestApi = (otherId: string, revision: string) =>
  apiRequest<FriendPerson>(
    `/v1/friends/${encodeURIComponent(otherId)}/accept`,
    {
      method: 'POST',
      body: { revision },
    },
  );

export const removeFriendshipApi = (otherId: string, revision: string) =>
  apiRequest<void>(
    `/v1/friends/${encodeURIComponent(otherId)}?revision=${encodeURIComponent(revision)}`,
    {
      method: 'DELETE',
    },
  );

export const fetchTripInvitationsApi = () =>
  apiRequest<FriendTripInvitation[]>('/v1/trip-invitations');

export const acceptTripInvitationApi = (id: string) =>
  apiRequest<{ tripId: string }>(
    `/v1/trip-invitations/${encodeURIComponent(id)}/accept`,
    {
      method: 'POST',
    },
  );

export const declineTripInvitationApi = (id: string) =>
  apiRequest<void>(`/v1/trip-invitations/${encodeURIComponent(id)}`, {
    method: 'DELETE',
  });

export const inviteFriendToTripApi = (tripId: string, recipientId: string) =>
  apiRequest<void>(
    `/v1/trips/${encodeURIComponent(tripId)}/friend-invitations/${encodeURIComponent(recipientId)}`,
    {
      method: 'POST',
    },
  );
