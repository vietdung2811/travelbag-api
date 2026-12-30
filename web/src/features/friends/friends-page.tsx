import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import {
  AlertCircle,
  Calendar,
  Check,
  Compass,
  Loader2,
  Search,
  UserCheck,
  UserMinus,
  UserPlus,
  Users,
  X,
} from 'lucide-react';
import { useState, type FormEvent } from 'react';
import { useNavigate, useSearchParams } from 'react-router-dom';
import { AppShell } from '../../components/app-shell';
import { useToast } from '../../components/toast-store';
import { ApiClientError } from '../../lib/api-client';
import { formatDateRangeVi, formatDateVi } from '../../lib/trip-utils';
import type { FriendPerson } from '../../types/api';
import { UserAvatar } from '../profile/user-avatar';
import {
  FRIENDS_QUERY_KEY,
  TRIP_INVITATIONS_QUERY_KEY,
  acceptFriendRequestApi,
  acceptTripInvitationApi,
  declineTripInvitationApi,
  fetchFriendsApi,
  fetchTripInvitationsApi,
  removeFriendshipApi,
  searchFriendsByEmailApi,
  sendFriendRequestApi,
} from './friends-api';
import { PublicProfileModal } from './public-profile-modal';

type FriendsTab = 'friends' | 'requests' | 'invitations';

const parseTab = (value: string | null): FriendsTab => {
  if (value === 'requests' || value === 'invitations') {
    return value;
  }
  return 'friends';
};

const friendErrorMessage = (error: unknown): string => {
  if (!(error instanceof ApiClientError)) {
    return 'Không thể thực hiện thao tác lúc này. Vui lòng thử lại.';
  }
  switch (error.code) {
    case 'FRIEND_EMAIL_REQUIRED':
      return 'Vui lòng nhập đầy đủ địa chỉ email của bạn bè.';
    case 'FRIEND_CHANGED':
      return 'Trạng thái kết bạn vừa thay đổi. Danh sách đã được làm mới.';
    case 'FRIEND_REQUEST_NOT_FOUND':
      return 'Lời mời kết bạn không còn tồn tại.';
    case 'INVITATION_UNAVAILABLE':
      return 'Lời mời vào chuyến đi đã hết hạn hoặc không còn tồn tại.';
    case 'TRIP_FULL':
      return 'Chuyến đi đã đạt giới hạn 100 thành viên.';
    default:
      return error.message;
  }
};

export const FriendsPage = () => {
  const queryClient = useQueryClient();
  const navigate = useNavigate();
  const toast = useToast();
  const [searchParams, setSearchParams] = useSearchParams();
  const activeTab = parseTab(searchParams.get('tab'));

  const [searchEmail, setSearchEmail] = useState('');
  const [searchResults, setSearchResults] = useState<FriendPerson[] | null>(
    null,
  );
  const [searchError, setSearchError] = useState<string | null>(null);
  const [actionError, setActionError] = useState<string | null>(null);
  const [confirmUnfriendId, setConfirmUnfriendId] = useState<string | null>(
    null,
  );
  const [viewingProfile, setViewingProfile] = useState<{
    userId: string;
    name: string;
    avatarUrl?: string | null;
  } | null>(null);

  const friendsQuery = useQuery({
    queryKey: FRIENDS_QUERY_KEY,
    queryFn: fetchFriendsApi,
  });

  const tripInvitationsQuery = useQuery({
    queryKey: TRIP_INVITATIONS_QUERY_KEY,
    queryFn: fetchTripInvitationsApi,
  });

  const invalidateFriends = () => {
    void queryClient.invalidateQueries({ queryKey: FRIENDS_QUERY_KEY });
  };

  const invalidateTripInvitations = () => {
    void queryClient.invalidateQueries({
      queryKey: TRIP_INVITATIONS_QUERY_KEY,
    });
    void queryClient.invalidateQueries({ queryKey: ['trips', 'summaries'] });
  };

  const syncSearchItem = (updated: FriendPerson | null, userId: string) => {
    setSearchResults((prev) => {
      if (!prev) {
        return prev;
      }
      return prev.map((person) => {
        if (person.userId !== userId) {
          return person;
        }
        return (
          updated ?? {
            ...person,
            status: 'none',
            revision: null,
          }
        );
      });
    });
  };

  const searchMutation = useMutation({
    mutationFn: (email: string) => searchFriendsByEmailApi(email),
    onSuccess: (results) => {
      setSearchError(null);
      setSearchResults(results);
    },
    onError: (err) => {
      setSearchError(friendErrorMessage(err));
      setSearchResults(null);
    },
  });

  const sendRequestMutation = useMutation({
    mutationFn: (otherId: string) => sendFriendRequestApi(otherId),
    onSuccess: (updated) => {
      setActionError(null);
      syncSearchItem(updated, updated.userId);
      invalidateFriends();
      toast.success(`Đã gửi lời mời kết bạn tới ${updated.name}.`);
    },
    onError: (err) => {
      setActionError(friendErrorMessage(err));
      invalidateFriends();
    },
  });

  const acceptRequestMutation = useMutation({
    mutationFn: (params: { otherId: string; revision: string }) =>
      acceptFriendRequestApi(params.otherId, params.revision),
    onSuccess: (updated) => {
      setActionError(null);
      syncSearchItem(updated, updated.userId);
      invalidateFriends();
      toast.success(`Bạn và ${updated.name} đã trở thành bạn bè.`);
    },
    onError: (err) => {
      setActionError(friendErrorMessage(err));
      invalidateFriends();
    },
  });

  const removeMutation = useMutation({
    mutationFn: (params: {
      otherId: string;
      revision: string;
      label: string;
    }) => removeFriendshipApi(params.otherId, params.revision),
    onSuccess: (_data, variables) => {
      setActionError(null);
      setConfirmUnfriendId(null);
      syncSearchItem(null, variables.otherId);
      invalidateFriends();
      toast.info(variables.label);
    },
    onError: (err) => {
      setActionError(friendErrorMessage(err));
      setConfirmUnfriendId(null);
      invalidateFriends();
    },
  });

  const acceptTripInviteMutation = useMutation({
    mutationFn: (id: string) => acceptTripInvitationApi(id),
    onSuccess: (joined) => {
      setActionError(null);
      invalidateTripInvitations();
      toast.success('Đã tham gia chuyến đi!');
      navigate(`/trips/${encodeURIComponent(joined.tripId)}`);
    },
    onError: (err) => {
      setActionError(friendErrorMessage(err));
      invalidateTripInvitations();
    },
  });

  const declineTripInviteMutation = useMutation({
    mutationFn: (id: string) => declineTripInvitationApi(id),
    onSuccess: () => {
      setActionError(null);
      invalidateTripInvitations();
      toast.info('Đã từ chối lời mời chuyến đi.');
    },
    onError: (err) => {
      setActionError(friendErrorMessage(err));
      invalidateTripInvitations();
    },
  });

  const handleSelectTab = (tab: FriendsTab) => {
    setActionError(null);
    if (tab === 'friends') {
      setSearchParams({}, { replace: true });
    } else {
      setSearchParams({ tab }, { replace: true });
    }
  };

  const handleSearchSubmit = (event: FormEvent) => {
    event.preventDefault();
    setSearchError(null);
    const trimmed = searchEmail.trim();
    if (!trimmed.includes('@') || trimmed.length < 3) {
      setSearchError('Vui lòng nhập đầy đủ địa chỉ email của bạn bè.');
      return;
    }
    searchMutation.mutate(trimmed);
  };

  const friends = friendsQuery.data?.friends ?? [];
  const incoming = friendsQuery.data?.incoming ?? [];
  const outgoing = friendsQuery.data?.outgoing ?? [];
  const tripInvitations = tripInvitationsQuery.data ?? [];

  const isMutatingFriend =
    sendRequestMutation.isPending ||
    acceptRequestMutation.isPending ||
    removeMutation.isPending;

  return (
    <AppShell>
      <div className="space-y-6">
        <div className="min-w-0">
          <h1 className="font-display text-[1.75rem] leading-[1.15] font-medium tracking-[-0.02em] text-balance text-ink sm:text-[2rem]">
            Bạn bè & lời mời
          </h1>
          <p className="mt-1.5 max-w-[65ch] text-sm leading-normal text-pretty text-ink-secondary">
            Kết nối bạn bè để mời nhanh vào các chuyến đi và quản lý lời mời
            đang chờ xác nhận
          </p>
        </div>

        <section className="tb-card rounded-2xl p-5">
          <div className="flex items-center gap-2 text-sm font-semibold text-ink">
            <UserPlus
              className="size-4 shrink-0 text-accent"
              strokeWidth={1.75}
              aria-hidden="true"
            />
            <h2>Tìm và kết bạn qua email</h2>
          </div>
          <p className="mt-1 text-xs leading-normal text-pretty text-ink-muted">
            Nhập chính xác email tài khoản TravelBag của người bạn muốn kết nối.
          </p>

          <form
            onSubmit={handleSearchSubmit}
            className="mt-4 flex flex-col gap-2.5 sm:flex-row"
          >
            <div className="relative min-w-0 flex-1">
              <Search
                className="pointer-events-none absolute top-1/2 start-3 size-4 -translate-y-1/2 text-ink-muted"
                strokeWidth={1.75}
                aria-hidden="true"
              />
              <input
                type="email"
                value={searchEmail}
                onChange={(event) => setSearchEmail(event.target.value)}
                placeholder="banbe@example.com"
                aria-label="Tìm bạn theo email"
                className="w-full rounded-lg border border-black/15 bg-surface py-2 ps-9 pe-3 text-base text-ink placeholder:text-ink-muted focus:border-accent focus:outline-none focus:ring-2 focus:ring-accent/20 sm:text-sm"
              />
            </div>
            <button
              type="submit"
              disabled={searchMutation.isPending}
              className="inline-flex shrink-0 items-center justify-center gap-1.5 rounded-lg bg-accent px-4 py-2 text-sm font-medium text-white transition-colors hover:bg-accent-hover disabled:opacity-60"
            >
              {searchMutation.isPending ? (
                <Loader2
                  className="size-4 shrink-0 animate-spin"
                  strokeWidth={2}
                  aria-hidden="true"
                />
              ) : null}
              <span>{searchMutation.isPending ? 'Đang tìm…' : 'Tìm kiếm'}</span>
            </button>
          </form>

          {searchError ? (
            <div
              role="alert"
              className="mt-3 flex items-start gap-2 rounded-lg border border-danger/20 bg-danger-soft px-3.5 py-2.5 text-xs text-danger"
            >
              <AlertCircle
                className="mt-0.5 size-3.5 shrink-0"
                strokeWidth={1.75}
                aria-hidden="true"
              />
              <span>{searchError}</span>
            </div>
          ) : null}

          {searchResults !== null ? (
            <div className="mt-4 border-t border-black/6 pt-4">
              {searchResults.length === 0 ? (
                <p className="text-xs text-ink-muted">
                  Không tìm thấy tài khoản TravelBag nào với email này.
                </p>
              ) : (
                <ul className="space-y-2.5">
                  {searchResults.map((person) => (
                    <li
                      key={person.userId}
                      className="flex flex-wrap items-center justify-between gap-3 rounded-xl border border-black/8 bg-paper px-3.5 py-3"
                    >
                      <button
                        type="button"
                        onClick={() =>
                          setViewingProfile({
                            userId: person.userId,
                            name: person.name,
                            avatarUrl: person.avatarUrl,
                          })
                        }
                        className="flex min-w-0 items-center gap-3 text-start hover:opacity-85"
                      >
                        <UserAvatar
                          name={person.name}
                          avatarUrl={person.avatarUrl}
                          size="sm"
                        />
                        <span className="truncate text-sm font-medium text-ink">
                          {person.name}
                        </span>
                      </button>

                      <div className="flex shrink-0 items-center gap-2">
                        {person.status === 'none' ? (
                          <button
                            type="button"
                            disabled={isMutatingFriend}
                            onClick={() =>
                              sendRequestMutation.mutate(person.userId)
                            }
                            className="inline-flex items-center gap-1.5 rounded-lg bg-accent py-1.5 ps-2.5 pe-3 text-xs font-medium text-white transition-colors hover:bg-accent-hover disabled:opacity-60"
                          >
                            <UserPlus
                              className="size-3.5 shrink-0"
                              strokeWidth={1.75}
                              aria-hidden="true"
                            />
                            <span>Kết bạn</span>
                          </button>
                        ) : person.status === 'friends' ? (
                          <span className="inline-flex items-center gap-1 rounded-full bg-success-soft px-2.5 py-1 text-xs font-medium text-success">
                            <UserCheck
                              className="size-3.5 shrink-0"
                              strokeWidth={1.75}
                              aria-hidden="true"
                            />
                            <span>Bạn bè</span>
                          </span>
                        ) : person.status === 'outgoing' && person.revision ? (
                          <button
                            type="button"
                            disabled={isMutatingFriend}
                            onClick={() =>
                              removeMutation.mutate({
                                otherId: person.userId,
                                revision: person.revision!,
                                label: `Đã hủy lời mời kết bạn tới ${person.name}.`,
                              })
                            }
                            className="rounded-lg border border-black/12 bg-surface px-3 py-1.5 text-xs font-medium text-ink-secondary transition-colors hover:bg-subtle disabled:opacity-60"
                          >
                            Đã gửi · Hủy
                          </button>
                        ) : person.status === 'incoming' && person.revision ? (
                          <>
                            <button
                              type="button"
                              disabled={isMutatingFriend}
                              onClick={() =>
                                acceptRequestMutation.mutate({
                                  otherId: person.userId,
                                  revision: person.revision!,
                                })
                              }
                              className="inline-flex items-center gap-1 rounded-lg bg-accent px-3 py-1.5 text-xs font-medium text-white transition-colors hover:bg-accent-hover disabled:opacity-60"
                            >
                              <Check
                                className="size-3.5 shrink-0"
                                strokeWidth={2}
                                aria-hidden="true"
                              />
                              <span>Chấp nhận</span>
                            </button>
                            <button
                              type="button"
                              disabled={isMutatingFriend}
                              onClick={() =>
                                removeMutation.mutate({
                                  otherId: person.userId,
                                  revision: person.revision!,
                                  label: `Đã từ chối lời mời của ${person.name}.`,
                                })
                              }
                              className="rounded-lg border border-black/12 bg-surface px-2.5 py-1.5 text-xs font-medium text-ink-secondary transition-colors hover:bg-subtle disabled:opacity-60"
                            >
                              Từ chối
                            </button>
                          </>
                        ) : null}
                      </div>
                    </li>
                  ))}
                </ul>
              )}
            </div>
          ) : null}
        </section>

        {actionError ? (
          <div
            role="alert"
            className="flex items-start gap-2 rounded-xl border border-danger/20 bg-danger-soft px-4 py-3 text-xs leading-normal text-pretty text-danger"
          >
            <AlertCircle
              className="mt-0.5 size-4 shrink-0"
              strokeWidth={1.75}
              aria-hidden="true"
            />
            <span>{actionError}</span>
          </div>
        ) : null}

        <div
          className="tb-scrollbar-none flex items-center gap-1 overflow-x-auto border-b border-black/10"
          role="tablist"
          aria-label="Mục bạn bè và lời mời"
        >
          <button
            type="button"
            role="tab"
            aria-selected={activeTab === 'friends'}
            onClick={() => handleSelectTab('friends')}
            className={`relative inline-flex shrink-0 items-center gap-2 px-3 py-2.5 text-sm font-medium whitespace-nowrap transition-colors ${
              activeTab === 'friends'
                ? 'text-ink after:absolute after:inset-x-1.5 after:bottom-0 after:h-[2px] after:rounded-full after:bg-accent'
                : 'text-ink-muted hover:text-ink'
            }`}
          >
            <span>Bạn bè</span>
            <span className="rounded-full bg-subtle px-1.5 py-0.5 font-mono text-[11px] text-ink-secondary tabular-nums">
              {friends.length}
            </span>
          </button>

          <button
            type="button"
            role="tab"
            aria-selected={activeTab === 'requests'}
            onClick={() => handleSelectTab('requests')}
            className={`relative inline-flex shrink-0 items-center gap-2 px-3 py-2.5 text-sm font-medium whitespace-nowrap transition-colors ${
              activeTab === 'requests'
                ? 'text-ink after:absolute after:inset-x-1.5 after:bottom-0 after:h-[2px] after:rounded-full after:bg-accent'
                : 'text-ink-muted hover:text-ink'
            }`}
          >
            <span>Lời mời kết bạn</span>
            {incoming.length > 0 ? (
              <span
                className={`rounded-full px-1.5 py-0.5 font-mono text-[11px] tabular-nums ${
                  activeTab === 'requests'
                    ? 'bg-accent text-white'
                    : 'bg-accent-soft text-accent-hover'
                }`}
              >
                {incoming.length}
              </span>
            ) : null}
          </button>

          <button
            type="button"
            role="tab"
            aria-selected={activeTab === 'invitations'}
            onClick={() => handleSelectTab('invitations')}
            className={`relative inline-flex shrink-0 items-center gap-2 px-3 py-2.5 text-sm font-medium whitespace-nowrap transition-colors ${
              activeTab === 'invitations'
                ? 'text-ink after:absolute after:inset-x-1.5 after:bottom-0 after:h-[2px] after:rounded-full after:bg-accent'
                : 'text-ink-muted hover:text-ink'
            }`}
          >
            <span>Lời mời chuyến đi</span>
            {tripInvitations.length > 0 ? (
              <span
                className={`rounded-full px-1.5 py-0.5 font-mono text-[11px] tabular-nums ${
                  activeTab === 'invitations'
                    ? 'bg-accent text-white'
                    : 'bg-accent-soft text-accent-hover'
                }`}
              >
                {tripInvitations.length}
              </span>
            ) : null}
          </button>
        </div>

        {activeTab === 'friends' ? (
          <section className="tb-card rounded-2xl p-5">
            {friendsQuery.isLoading ? (
              <p className="text-sm text-ink-muted">
                Đang tải danh sách bạn bè…
              </p>
            ) : friendsQuery.isError ? (
              <div className="flex items-center gap-3 text-sm text-danger">
                <span>Không tải được danh sách bạn bè.</span>
                <button
                  type="button"
                  onClick={() => void friendsQuery.refetch()}
                  className="underline [text-underline-position:from-font] decoration-from-font"
                >
                  Thử lại
                </button>
              </div>
            ) : friends.length === 0 ? (
              <div className="py-8 text-center">
                <Users
                  className="mx-auto size-8 text-ink-muted"
                  strokeWidth={1.5}
                  aria-hidden="true"
                />
                <p className="mt-3 text-sm font-medium text-ink">
                  Chưa có bạn bè nào
                </p>
                <p className="mx-auto mt-1 max-w-[44ch] text-xs leading-normal text-pretty text-ink-muted">
                  Nhập email ở khung tìm kiếm phía trên để gửi lời mời kết bạn
                  và mời nhanh vào các chuyến đi.
                </p>
              </div>
            ) : (
              <ul className="divide-y divide-black/6">
                {friends.map((friend) => {
                  const confirming = confirmUnfriendId === friend.userId;
                  return (
                    <li
                      key={friend.userId}
                      className="flex flex-wrap items-center justify-between gap-3 py-3 first:pt-0 last:pb-0"
                    >
                      <button
                        type="button"
                        onClick={() =>
                          setViewingProfile({
                            userId: friend.userId,
                            name: friend.name,
                            avatarUrl: friend.avatarUrl,
                          })
                        }
                        className="flex min-w-0 items-center gap-3 text-start hover:opacity-85"
                      >
                        <UserAvatar
                          name={friend.name}
                          avatarUrl={friend.avatarUrl}
                          size="md"
                        />
                        <div className="min-w-0">
                          <p className="truncate text-sm font-medium text-ink">
                            {friend.name}
                          </p>
                          <p className="text-xs text-ink-muted">Xem hồ sơ</p>
                        </div>
                      </button>

                      <div className="flex shrink-0 items-center gap-2">
                        {confirming && friend.revision ? (
                          <>
                            <button
                              type="button"
                              disabled={isMutatingFriend}
                              onClick={() =>
                                removeMutation.mutate({
                                  otherId: friend.userId,
                                  revision: friend.revision!,
                                  label: `Đã hủy kết bạn với ${friend.name}.`,
                                })
                              }
                              className="rounded-lg bg-danger px-2.5 py-1.5 text-xs font-medium text-white transition-colors hover:bg-danger/90 disabled:opacity-60"
                            >
                              Xác nhận hủy
                            </button>
                            <button
                              type="button"
                              onClick={() => setConfirmUnfriendId(null)}
                              className="rounded-lg border border-black/12 bg-surface px-2.5 py-1.5 text-xs font-medium text-ink-secondary transition-colors hover:bg-subtle"
                            >
                              Giữ lại
                            </button>
                          </>
                        ) : (
                          <button
                            type="button"
                            onClick={() => setConfirmUnfriendId(friend.userId)}
                            className="inline-flex items-center gap-1.5 rounded-lg border border-black/10 bg-surface py-1.5 ps-2.5 pe-3 text-xs font-medium text-ink-secondary transition-colors hover:border-danger/30 hover:bg-danger-soft hover:text-danger"
                          >
                            <UserMinus
                              className="size-3.5 shrink-0"
                              strokeWidth={1.75}
                              aria-hidden="true"
                            />
                            <span>Hủy kết bạn</span>
                          </button>
                        )}
                      </div>
                    </li>
                  );
                })}
              </ul>
            )}
          </section>
        ) : activeTab === 'requests' ? (
          <div className="grid grid-cols-1 gap-6 lg:grid-cols-2">
            <section className="tb-card rounded-2xl p-5">
              <div className="flex items-center justify-between gap-2 border-b border-black/6 pb-3">
                <h2 className="text-sm font-semibold text-ink">
                  Lời mời đã nhận
                </h2>
                <span className="font-mono text-xs text-ink-muted tabular-nums">
                  {incoming.length}
                </span>
              </div>

              {friendsQuery.isLoading ? (
                <p className="mt-4 text-sm text-ink-muted">Đang tải…</p>
              ) : incoming.length === 0 ? (
                <p className="mt-4 text-xs text-ink-muted">
                  Hiện không có lời mời kết bạn nào đang chờ bạn duyệt.
                </p>
              ) : (
                <ul className="mt-4 divide-y divide-black/6">
                  {incoming.map((person) => (
                    <li
                      key={person.userId}
                      className="flex flex-wrap items-center justify-between gap-3 py-3 first:pt-0 last:pb-0"
                    >
                      <button
                        type="button"
                        onClick={() =>
                          setViewingProfile({
                            userId: person.userId,
                            name: person.name,
                            avatarUrl: person.avatarUrl,
                          })
                        }
                        className="flex min-w-0 items-center gap-3 text-start hover:opacity-85"
                      >
                        <UserAvatar
                          name={person.name}
                          avatarUrl={person.avatarUrl}
                          size="sm"
                        />
                        <span className="truncate text-sm font-medium text-ink">
                          {person.name}
                        </span>
                      </button>

                      {person.revision ? (
                        <div className="flex shrink-0 items-center gap-2">
                          <button
                            type="button"
                            disabled={isMutatingFriend}
                            onClick={() =>
                              acceptRequestMutation.mutate({
                                otherId: person.userId,
                                revision: person.revision!,
                              })
                            }
                            className="inline-flex items-center gap-1 rounded-lg bg-accent px-3 py-1.5 text-xs font-medium text-white transition-colors hover:bg-accent-hover disabled:opacity-60"
                          >
                            <Check
                              className="size-3.5 shrink-0"
                              strokeWidth={2}
                              aria-hidden="true"
                            />
                            <span>Chấp nhận</span>
                          </button>
                          <button
                            type="button"
                            disabled={isMutatingFriend}
                            onClick={() =>
                              removeMutation.mutate({
                                otherId: person.userId,
                                revision: person.revision!,
                                label: `Đã từ chối lời mời của ${person.name}.`,
                              })
                            }
                            className="rounded-lg border border-black/12 bg-surface px-2.5 py-1.5 text-xs font-medium text-ink-secondary transition-colors hover:bg-subtle disabled:opacity-60"
                          >
                            Từ chối
                          </button>
                        </div>
                      ) : null}
                    </li>
                  ))}
                </ul>
              )}
            </section>

            <section className="tb-card rounded-2xl p-5">
              <div className="flex items-center justify-between gap-2 border-b border-black/6 pb-3">
                <h2 className="text-sm font-semibold text-ink">
                  Lời mời đã gửi
                </h2>
                <span className="font-mono text-xs text-ink-muted tabular-nums">
                  {outgoing.length}
                </span>
              </div>

              {friendsQuery.isLoading ? (
                <p className="mt-4 text-sm text-ink-muted">Đang tải…</p>
              ) : outgoing.length === 0 ? (
                <p className="mt-4 text-xs text-ink-muted">
                  Bạn chưa có lời mời kết bạn nào đang chờ phản hồi.
                </p>
              ) : (
                <ul className="mt-4 divide-y divide-black/6">
                  {outgoing.map((person) => (
                    <li
                      key={person.userId}
                      className="flex flex-wrap items-center justify-between gap-3 py-3 first:pt-0 last:pb-0"
                    >
                      <div className="flex min-w-0 items-center gap-3">
                        <UserAvatar
                          name={person.name}
                          avatarUrl={person.avatarUrl}
                          size="sm"
                        />
                        <span className="truncate text-sm font-medium text-ink">
                          {person.name}
                        </span>
                      </div>

                      {person.revision ? (
                        <button
                          type="button"
                          disabled={isMutatingFriend}
                          onClick={() =>
                            removeMutation.mutate({
                              otherId: person.userId,
                              revision: person.revision!,
                              label: `Đã hủy lời mời kết bạn tới ${person.name}.`,
                            })
                          }
                          className="inline-flex shrink-0 items-center gap-1 rounded-lg border border-black/12 bg-surface px-2.5 py-1.5 text-xs font-medium text-ink-secondary transition-colors hover:bg-subtle disabled:opacity-60"
                        >
                          <X
                            className="size-3.5 shrink-0"
                            strokeWidth={1.75}
                            aria-hidden="true"
                          />
                          <span>Hủy lời mời</span>
                        </button>
                      ) : null}
                    </li>
                  ))}
                </ul>
              )}
            </section>
          </div>
        ) : (
          <section className="tb-card rounded-2xl p-5">
            {tripInvitationsQuery.isLoading ? (
              <p className="text-sm text-ink-muted">
                Đang tải lời mời chuyến đi…
              </p>
            ) : tripInvitationsQuery.isError ? (
              <div className="flex items-center gap-3 text-sm text-danger">
                <span>Không tải được danh sách lời mời chuyến đi.</span>
                <button
                  type="button"
                  onClick={() => void tripInvitationsQuery.refetch()}
                  className="underline [text-underline-position:from-font] decoration-from-font"
                >
                  Thử lại
                </button>
              </div>
            ) : tripInvitations.length === 0 ? (
              <div className="py-8 text-center">
                <Compass
                  className="mx-auto size-8 text-ink-muted"
                  strokeWidth={1.5}
                  aria-hidden="true"
                />
                <p className="mt-3 text-sm font-medium text-ink">
                  Chưa có lời mời chuyến đi nào
                </p>
                <p className="mx-auto mt-1 max-w-[44ch] text-xs leading-normal text-pretty text-ink-muted">
                  Khi bạn bè mời bạn tham gia chuyến đi chung, lời mời sẽ xuất
                  hiện tại đây để bạn xác nhận.
                </p>
              </div>
            ) : (
              <ul className="divide-y divide-black/6">
                {tripInvitations.map((invitation) => (
                  <li
                    key={invitation.id}
                    className="flex flex-wrap items-center justify-between gap-4 py-3.5 first:pt-0 last:pb-0"
                  >
                    <div className="min-w-0 space-y-1">
                      <p className="truncate text-sm font-semibold text-ink">
                        {invitation.tripName}
                      </p>
                      <p className="text-xs text-ink-secondary">
                        Người mời:{' '}
                        <span className="font-medium text-ink">
                          {invitation.organizer}
                        </span>
                      </p>
                      <div className="flex flex-wrap items-center gap-x-3 gap-y-1 font-mono text-[11px] text-ink-muted tabular-nums">
                        <span className="inline-flex items-center gap-1">
                          <Calendar
                            className="size-3 shrink-0"
                            strokeWidth={1.75}
                            aria-hidden="true"
                          />
                          {formatDateRangeVi(
                            invitation.startDate,
                            invitation.numberOfDays,
                          )}
                        </span>
                        <span>
                          Hết hạn{' '}
                          {formatDateVi(invitation.expiresAt.slice(0, 10))}
                        </span>
                      </div>
                    </div>

                    <div className="flex shrink-0 items-center gap-2">
                      <button
                        type="button"
                        disabled={
                          acceptTripInviteMutation.isPending ||
                          declineTripInviteMutation.isPending
                        }
                        onClick={() =>
                          acceptTripInviteMutation.mutate(invitation.id)
                        }
                        className="inline-flex items-center gap-1.5 rounded-lg bg-accent py-1.5 ps-3 pe-3.5 text-xs font-medium text-white transition-colors hover:bg-accent-hover disabled:opacity-60"
                      >
                        <Check
                          className="size-3.5 shrink-0"
                          strokeWidth={2}
                          aria-hidden="true"
                        />
                        <span>Tham gia</span>
                      </button>
                      <button
                        type="button"
                        disabled={
                          acceptTripInviteMutation.isPending ||
                          declineTripInviteMutation.isPending
                        }
                        onClick={() =>
                          declineTripInviteMutation.mutate(invitation.id)
                        }
                        className="rounded-lg border border-black/12 bg-surface px-3 py-1.5 text-xs font-medium text-ink-secondary transition-colors hover:bg-subtle disabled:opacity-60"
                      >
                        Từ chối
                      </button>
                    </div>
                  </li>
                ))}
              </ul>
            )}
          </section>
        )}
      </div>

      <PublicProfileModal
        userId={viewingProfile?.userId ?? null}
        fallbackName={viewingProfile?.name}
        fallbackAvatarUrl={viewingProfile?.avatarUrl}
        onClose={() => setViewingProfile(null)}
      />
    </AppShell>
  );
};
