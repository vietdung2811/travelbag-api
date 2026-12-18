import { apiRequest } from '../../lib/api-client';
import type {
  TripInvitationPreview,
  TripInvitationResponse,
  TripMember,
  TripMembersResponse,
  TripRole,
} from '../../types/api';

export const fetchTripMembersApi = (tripId: string) =>
  apiRequest<TripMembersResponse>(
    `/v1/trips/${encodeURIComponent(tripId)}/members`,
  );

export const inviteMemberByEmailApi = (
  tripId: string,
  email: string,
  role: Extract<TripRole, 'editor' | 'member'>,
) =>
  apiRequest<TripMember>(`/v1/trips/${encodeURIComponent(tripId)}/members`, {
    method: 'POST',
    body: { email, role },
  });

export const changeMemberRoleApi = (
  tripId: string,
  memberId: string,
  role: Extract<TripRole, 'editor' | 'member'>,
) =>
  apiRequest<void>(
    `/v1/trips/${encodeURIComponent(tripId)}/members/${encodeURIComponent(memberId)}`,
    {
      method: 'PATCH',
      body: { role },
    },
  );

export const removeMemberApi = (tripId: string, memberId: string) =>
  apiRequest<void>(
    `/v1/trips/${encodeURIComponent(tripId)}/members/${encodeURIComponent(memberId)}`,
    {
      method: 'DELETE',
    },
  );

export const createInvitationLinkApi = (tripId: string) =>
  apiRequest<TripInvitationResponse>(
    `/v1/trips/${encodeURIComponent(tripId)}/invitation`,
    {
      method: 'POST',
    },
  );

export const revokeInvitationLinkApi = (tripId: string) =>
  apiRequest<void>(`/v1/trips/${encodeURIComponent(tripId)}/invitation`, {
    method: 'DELETE',
  });

export const previewInvitationApi = (token: string) =>
  apiRequest<TripInvitationPreview>(
    `/v1/invitations/${encodeURIComponent(token)}`,
    {
      skipAuth: true,
      skipRefresh: true,
    },
  );

export const joinInvitationApi = (token: string) =>
  apiRequest<{ tripId: string }>(
    `/v1/invitations/${encodeURIComponent(token)}/join`,
    {
      method: 'POST',
    },
  );
