export type ApiErrorPayload = {
  code: string;
  message: string;
  errors?: Record<string, string[]>;
  currentVersion?: number;
};

export type AuthUser = {
  id: string;
  email: string;
};

export type AuthResponse = {
  user: AuthUser;
  accessToken: string;
  accessTokenExpiresAt: string;
};

export type TripStatus = 'draft' | 'active' | 'completed';
export type TripRole = 'owner' | 'editor' | 'member';
export type PlaceProvider = 'manual' | 'google' | 'vietmap';
export type PlaceActivity =
  | 'sightseeing'
  | 'dining'
  | 'cafe'
  | 'shopping'
  | 'lodging'
  | 'photo'
  | 'entertainment'
  | 'worship'
  | 'beach'
  | 'outdoor'
  | 'other';

export type TripSummary = {
  id: string;
  name: string;
  startDate: string;
  numberOfDays: number;
  status: TripStatus;
  role: TripRole;
  memberCount: number;
  stopCount: number;
  previewPlaceNames: string[];
  previewHasGoogleAttribution: boolean;
  coverPhotoUrl?: string | null;
  budgetMinor?: number | null;
  startedAt: string | null;
  completedAt: string | null;
};

export type TripPlace = {
  id: string;
  dayId: string;
  position: number;
  name: string | null;
  note: string | null;
  provider: string;
  providerPlaceId: string | null;
  placeId: string | null;
  address: string | null;
  latitude: number | null;
  longitude: number | null;
  photo: string | null;
  startTime: string | null;
  endTime: string | null;
  activity: string | null;
  createdAt: string;
  updatedAt: string;
};

export type TripDay = {
  id: string;
  tripId: string;
  dayNumber: number;
  date: string;
  version: number;
  isFinalized?: boolean;
  finalizedAt?: string | null;
  finalizedBy?: string | null;
  finalizedByName?: string | null;
  places: TripPlace[];
};

export type ItineraryRevisionAction =
  | 'place_added'
  | 'place_updated'
  | 'place_removed'
  | 'places_reordered'
  | 'day_finalized'
  | 'day_unfinalized'
  | 'day_restored';

export type DayRevisionItem = {
  id: string;
  tripId: string;
  dayId: string;
  version: number;
  action: ItineraryRevisionAction;
  actorId: string | null;
  actorName: string;
  summary: string;
  details: Record<string, unknown> | null;
  placeCount: number;
  createdAt: string;
};

export type DayHistoryPage = {
  items: DayRevisionItem[];
  page: number;
  limit: number;
  total: number;
  totalPages: number;
};

export type TripDetail = {
  id: string;
  name: string;
  startDate: string;
  numberOfDays: number;
  days: TripDay[];
  status: TripStatus;
  version: number;
  createdAt: string;
  updatedAt: string;
  role: TripRole;
  memberCount: number;
  note: string | null;
  requireApproval?: boolean;
  budgetMinor?: number | null;
  startedAt: string | null;
  completedAt: string | null;
};

export type CreateTripInput = {
  id: string;
  name: string;
  startDate: string;
  numberOfDays: number;
  days: Array<{
    id: string;
    dayNumber: number;
    date: string;
    places: [];
  }>;
  note?: string;
  requireApproval?: boolean;
  budgetMinor?: number | null;
};

export type UpdateTripInput = {
  name?: string;
  startDate?: string;
  numberOfDays?: number;
  note?: string;
  requireApproval?: boolean;
  budgetMinor?: number | null;
  days?: Array<{
    id: string;
    dayNumber: number;
    date: string;
    places: Array<{
      id: string;
      position: number;
      name?: string;
      note?: string;
      provider: string;
      providerPlaceId?: string;
      placeId?: string;
      address?: string;
      latitude?: number;
      longitude?: number;
      photo?: string;
      startTime?: string;
      endTime?: string;
      activity?: string;
    }>;
  }>;
  expectedVersion: number;
};

export type PlaceLocationBias = {
  latitude: number;
  longitude: number;
  radiusMeters: number;
};

export type PlaceAutocompleteSuggestion = {
  providerPlaceId: string;
  text: string;
  mainText: string;
  secondaryText: string;
};

export type PlaceAutocompleteResponse = {
  suggestions: PlaceAutocompleteSuggestion[];
  provider: 'google';
  requiresGoogleAttribution: boolean;
};

export type PlaceDetailsResponse = {
  provider: 'google';
  providerPlaceId: string;
  name: string;
  address: string | null;
  latitude: number | null;
  longitude: number | null;
  photo: string | null;
  rating: number | null;
  userRatingCount: number | null;
  requiresGoogleAttribution: boolean;
};

export type AddTripPlaceInput = {
  id?: string;
  name: string;
  note?: string;
  provider?: PlaceProvider;
  providerPlaceId?: string;
  address?: string;
  latitude?: number;
  longitude?: number;
  photo?: string;
  startTime?: string;
  endTime?: string;
  activity?: PlaceActivity;
  expectedVersion: number;
};

export type UpdateTripPlaceInput = {
  name?: string;
  note?: string;
  address?: string;
  startTime?: string;
  endTime?: string;
  activity?: PlaceActivity;
  expectedVersion: number;
};

export type TripMember = {
  userId: string;
  name: string;
  avatarUrl?: string | null;
  role: TripRole;
  isYou: boolean;
};

export type ProfileResponse = {
  displayName: string;
  email: string;
  bio: string | null;
  hometown: string | null;
  birthday: string | null;
  avatarPhotoId: string | null;
  avatarUrl: string | null;
  version: number;
  hometownPlaceId: string | null;
  hometownRequiresGoogleAttribution: boolean;
};

export type ProfileWriteInput = {
  displayName?: string | null;
  bio?: string | null;
  hometown?: string | null;
  birthday?: string | null;
  avatarPhotoId?: string | null;
  expectedVersion: number;
};

export type PublicProfileResponse = {
  userId: string;
  displayName: string;
  bio: string | null;
  hometown: string | null;
  avatarUrl: string | null;
  isYou: boolean;
  hometownRequiresGoogleAttribution: boolean;
  isBlocked: boolean;
};

export type FriendStatus = 'none' | 'incoming' | 'outgoing' | 'friends';

export type FriendPerson = {
  userId: string;
  name: string;
  avatarUrl?: string | null;
  status: FriendStatus;
  revision: string | null;
};

export type FriendsListResponse = {
  friends: FriendPerson[];
  incoming: FriendPerson[];
  outgoing: FriendPerson[];
};

export type FriendTripInvitation = {
  id: string;
  tripId: string;
  tripName: string;
  organizer: string;
  startDate: string;
  numberOfDays: number;
  expiresAt: string;
};

export type TripMembersResponse = {
  members: TripMember[];
  invitationExpiresAt: string | null;
};

export type TripInvitationResponse = {
  token: string;
  expiresAt: string;
};

export type TripInvitationPreview = {
  name: string;
  startDate: string;
  numberOfDays: number;
  organizer: string;
  expiresAt: string;
};

export type MediaStatus =
  'uploading' | 'pending' | 'processing' | 'ready' | 'failed' | 'expired';

export type MediaUploadSession = {
  mediaId: string;
  uploadId: string;
  putUrl: string;
  method: 'PUT';
  requiredHeaders: Record<string, string>;
  expiresAt: string;
  statusUrl: string;
};

export type MediaUploadStatus = {
  mediaId: string;
  status: MediaStatus;
  errorCode: string | null;
};

export type PhotoUrlsResponse = {
  id: string;
  url: string;
  expiresAt: string;
  thumbnailUrl: string | null;
  feedUrl: string | null;
  processingStatus: MediaStatus;
};

export type MemoryReaction = {
  emoji: string;
  count: number;
  isYou: boolean;
};

export type MemorySortOption =
  | 'newest'
  | 'oldest'
  | 'author_asc'
  | 'author_desc'
  | 'most_reacted'
  | 'by_stop';

export type TripMemory = {
  id: string;
  tripId: string;
  authorId?: string;
  authorName: string;
  isYou: boolean;
  canEdit?: boolean;
  canDelete: boolean;
  kind: 'note' | 'checkin' | 'photo';
  stopId: string | null;
  stopName: string | null;
  dayDate: string | null;
  text: string | null;
  collectionId?: string | null;
  collectionTitle?: string | null;
  hasPhoto: boolean;
  createdAt: string;
  googlePlace: boolean;
  reactions: MemoryReaction[];
  authorAvatarUrl: string | null;
  onSite: boolean;
  latitude: number | null;
  longitude: number | null;
};

export type NotificationKind =
  | 'friend_request'
  | 'friend_accepted'
  | 'trip_invitation'
  | 'memory_reaction'
  | 'friend_checkin'
  | 'post_like'
  | 'post_comment'
  | 'post_save'
  | 'itinerary_copy'
  | 'checklist_assigned'
  | 'itinerary_day_finalized'
  | 'trip_expense_added'
  | 'trip_photo_added'
  | 'change_request_created'
  | 'change_request_approved'
  | 'change_request_rejected';

export type ChangeRequestAction =
  'place_added' | 'place_updated' | 'place_removed' | 'places_reordered';

export type ChangeRequestStatus =
  'pending' | 'approved' | 'rejected' | 'cancelled';

export type ChangeRequestVoteValue = 'up' | 'down';

export type ChangeRequestVoteItem = {
  userId: string;
  userName: string;
  value: ChangeRequestVoteValue;
};

export type DayChangeProposal = {
  id: string;
  tripId: string;
  dayId: string;
  dayNumber: number;
  proposerId: string;
  proposerName: string;
  action: ChangeRequestAction;
  summary: string;
  reason: string | null;
  payload: Record<string, unknown>;
  baseVersion: number;
  status: ChangeRequestStatus;
  upVotes: number;
  downVotes: number;
  totalVotes: number;
  approvalPercent: number | null;
  myVote: ChangeRequestVoteValue | null;
  votes: ChangeRequestVoteItem[];
  canApprove: boolean;
  canCancel: boolean;
  reviewedByName: string | null;
  reviewNote: string | null;
  reviewedAt: string | null;
  createdAt: string;
  supersededCount?: number;
};

export type ApproveProposalResponse = {
  proposal: DayChangeProposal;
  day: TripDay;
};

export type NotificationItem = {
  id: string;
  kind: NotificationKind;
  actorName: string | null;
  title: string | null;
  createdAt: string;
  isRead: boolean;
  postId: string | null;
  tripId: string | null;
  available: boolean;
  message: string;
};

export type NotificationsPage = {
  items: NotificationItem[];
  nextCursor: string | null;
  unreadCount: number;
};

export type UnreadNotificationsResponse = {
  unreadCount: number;
};

export type ChecklistCategory =
  'documents' | 'clothing' | 'health' | 'shared' | 'other';

export type ChecklistItem = {
  id: string;
  tripId: string;
  title: string;
  category: ChecklistCategory;
  quantity: number;
  assigneeId: string | null;
  assigneeName: string | null;
  checked: boolean;
  checkedBy: string | null;
  checkedByName: string | null;
  checkedAt: string | null;
  version: number;
  createdBy: string;
  createdAt: string;
  updatedAt: string;
};

export type ChecklistSummary = {
  total: number;
  checked: number;
  assignedToMe: number;
  uncheckedAssignedToMe: number;
};

export type ChecklistListResponse = {
  items: ChecklistItem[];
  summary: ChecklistSummary;
};

export type CreateChecklistItemInput = {
  title: string;
  category: ChecklistCategory;
  quantity: number;
  assigneeId: string | null;
};

export type UpdateChecklistItemInput = {
  title?: string;
  category?: ChecklistCategory;
  quantity?: number;
  assigneeId?: string | null;
  checked?: boolean;
  expectedVersion: number;
};

export type ExpenseSplitType = 'equal' | 'exact' | 'shares';

export type ExpenseCategory =
  'food' | 'transport' | 'lodging' | 'tickets' | 'shopping' | 'other';

export type ExpenseCategoryBreakdown = {
  category: ExpenseCategory;
  amountMinor: number;
  count: number;
  percentage: number;
};

export type ExpenseSplit = {
  userId: string;
  userName: string;
  amountMinor: number;
  share: number | null;
};

export type TripExpense = {
  id: string;
  tripId: string;
  title: string;
  amountMinor: number;
  currency: string;
  category?: ExpenseCategory;
  paidBy: string;
  paidByName: string;
  splitType: ExpenseSplitType;
  splits: ExpenseSplit[];
  expenseDate: string;
  note: string | null;
  version: number;
  createdBy: string;
  canEdit: boolean;
  createdAt: string;
  updatedAt: string;
};

export type TripSettlement = {
  id: string;
  tripId: string;
  fromUserId: string;
  fromUserName: string;
  toUserId: string;
  toUserName: string;
  amountMinor: number;
  currency: string;
  note: string | null;
  settledAt: string;
  createdBy: string;
  canDelete: boolean;
  createdAt: string;
};

export type TripExpensesResponse = {
  expenses: TripExpense[];
  settlements: TripSettlement[];
};

export type MemberBalance = {
  userId: string;
  userName: string;
  paidMinor: number;
  owedMinor: number;
  settledOutMinor: number;
  settledInMinor: number;
  netMinor: number;
};

export type SuggestedTransfer = {
  fromUserId: string;
  fromUserName: string;
  toUserId: string;
  toUserName: string;
  amountMinor: number;
};

export type ExpenseSummaryResponse = {
  currency: string;
  totalSpentMinor: number;
  budgetMinor?: number | null;
  expenseCount: number;
  settlementCount: number;
  algorithm: 'dp-bitmask' | 'greedy';
  categoryBreakdown?: ExpenseCategoryBreakdown[];
  balances: MemberBalance[];
  transfers: SuggestedTransfer[];
};

export type ExpenseSplitInput = {
  userId: string;
  amountMinor?: number;
  share?: number;
};

export type CreateExpenseInput = {
  title: string;
  amountMinor: number;
  category?: ExpenseCategory;
  paidBy: string;
  splitType: ExpenseSplitType;
  splits: ExpenseSplitInput[];
  expenseDate: string;
  note?: string | null;
};

export type UpdateExpenseInput = {
  title?: string;
  amountMinor?: number;
  category?: ExpenseCategory;
  paidBy?: string;
  splitType?: ExpenseSplitType;
  splits?: ExpenseSplitInput[];
  expenseDate?: string;
  note?: string | null;
  expectedVersion: number;
};

export type CreateSettlementInput = {
  fromUserId: string;
  toUserId: string;
  amountMinor: number;
  note?: string | null;
};

export type BookingType =
  'flight' | 'hotel' | 'train' | 'car' | 'ticket' | 'other';

export type BookingStatus = 'confirmed' | 'pending' | 'cancelled';

export type BookingVisibility = 'group' | 'private';

export type BookingAttachment = {
  id: string;
  fileName: string;
  contentType: string;
  sizeBytes: number;
  encrypted?: boolean;
  uploadedBy: string;
  uploadedAt: string;
};

export type TripBooking = {
  id: string;
  tripId: string;
  type: BookingType;
  status: BookingStatus;
  visibility?: BookingVisibility;
  title: string;
  providerName: string | null;
  confirmationCode: string | null;
  startDate: string | null;
  startTime: string | null;
  endDate: string | null;
  endTime: string | null;
  location: string | null;
  referenceUrl: string | null;
  note: string | null;
  attachments: BookingAttachment[];
  version: number;
  createdBy: string;
  createdByName: string;
  canEdit: boolean;
  createdAt: string;
  updatedAt: string;
};

export type CreateBookingInput = {
  type: BookingType;
  status?: BookingStatus;
  visibility?: BookingVisibility;
  title: string;
  providerName?: string | null;
  confirmationCode?: string | null;
  startDate?: string | null;
  startTime?: string | null;
  endDate?: string | null;
  endTime?: string | null;
  location?: string | null;
  referenceUrl?: string | null;
  note?: string | null;
};

export type UpdateBookingInput = {
  type?: BookingType;
  status?: BookingStatus;
  visibility?: BookingVisibility;
  title?: string;
  providerName?: string | null;
  confirmationCode?: string | null;
  startDate?: string | null;
  startTime?: string | null;
  endDate?: string | null;
  endTime?: string | null;
  location?: string | null;
  referenceUrl?: string | null;
  note?: string | null;
  expectedVersion: number;
};

export type BookingAttachmentUploadResponse = {
  attachmentId: string;
  key: string;
  uploadUrl: string;
  expiresAt: string;
};

export type BookingAttachmentUrlResponse = {
  url: string;
  fileName: string;
  contentType: string;
  expiresAt: string;
};
