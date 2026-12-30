export type RealtimeEventName =
  | 'trip:updated'
  | 'itinerary:updated'
  | 'checklist:updated'
  | 'expense:updated'
  | 'booking:updated'
  | 'memory:updated'
  | 'media:ready'
  | 'presence:updated'
  | 'notification:new'
  | 'notification:retracted';

export type RealtimeTargetScope = 'trip' | 'user';

export type RealtimeBroadcastMessage = {
  originId: string;
  scope: RealtimeTargetScope;
  targetId: string;
  event: RealtimeEventName;
  payload: Record<string, unknown>;
  emittedAt: string;
};

export type PresenceUser = {
  userId: string;
  name: string;
};
