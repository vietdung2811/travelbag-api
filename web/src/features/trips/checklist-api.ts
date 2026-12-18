import { apiRequest } from '../../lib/api-client';
import type {
  ChecklistItem,
  ChecklistListResponse,
  CreateChecklistItemInput,
  UpdateChecklistItemInput,
} from '../../types/api';

export const fetchTripChecklistApi = (tripId: string) =>
  apiRequest<ChecklistListResponse>(
    `/v1/trips/${encodeURIComponent(tripId)}/checklist`,
  );

export const createChecklistItemApi = (
  tripId: string,
  input: CreateChecklistItemInput,
) =>
  apiRequest<ChecklistItem>(
    `/v1/trips/${encodeURIComponent(tripId)}/checklist`,
    {
      method: 'POST',
      body: {
        title: input.title,
        category: input.category,
        quantity: input.quantity,
        assigneeId: input.assigneeId,
      },
    },
  );

export const updateChecklistItemApi = (
  tripId: string,
  itemId: string,
  input: UpdateChecklistItemInput,
) =>
  apiRequest<ChecklistItem>(
    `/v1/trips/${encodeURIComponent(tripId)}/checklist/${encodeURIComponent(itemId)}`,
    {
      method: 'PATCH',
      body: input,
    },
  );

export const deleteChecklistItemApi = (tripId: string, itemId: string) =>
  apiRequest<void>(
    `/v1/trips/${encodeURIComponent(tripId)}/checklist/${encodeURIComponent(itemId)}`,
    {
      method: 'DELETE',
    },
  );
