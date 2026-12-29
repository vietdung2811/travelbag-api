import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import {
  AlertCircle,
  Check,
  Copy,
  Link2,
  LogOut,
  Search,
  Trash2,
  UserPlus,
  Users,
} from 'lucide-react';
import { useMemo, useState, type FormEvent } from 'react';
import { Link, useNavigate } from 'react-router-dom';
import { useToast } from '../../components/toast-store';
import { ApiClientError } from '../../lib/api-client';
import { formatDateVi, tripRoleLabel } from '../../lib/trip-utils';
import type { TripDetail, TripRole } from '../../types/api';
import {
  FRIENDS_QUERY_KEY,
  fetchFriendsApi,
  inviteFriendToTripApi,
} from '../friends/friends-api';
import { UserAvatar } from '../profile/user-avatar';
import {
  changeMemberRoleApi,
  createInvitationLinkApi,
  fetchTripMembersApi,
  inviteMemberByEmailApi,
  removeMemberApi,
  revokeInvitationLinkApi,
} from './sharing-api';

const sharingErrorMessage = (error: unknown): string => {
  if (!(error instanceof ApiClientError)) {
    return 'Không thể thực hiện thao tác lúc này. Vui lòng thử lại.';
  }
  switch (error.code) {
    case 'USER_NOT_FOUND':
      return 'Email này chưa có tài khoản TravelBag. Hãy tạo link mời bên dưới để bạn bè đăng ký và tham gia.';
    case 'MEMBER_ALREADY_EXISTS':
      return 'Tài khoản này đã là thành viên của chuyến đi.';
    case 'TRIP_FULL':
      return 'Chuyến đi đã đạt tối đa 100 thành viên.';
    default:
      return error.message;
  }
};

export const MembersTab = ({ trip }: { trip: TripDetail }) => {
  const queryClient = useQueryClient();
  const navigate = useNavigate();
  const toast = useToast();
  const isOwner = trip.role === 'owner';

  const [email, setEmail] = useState('');
  const [role, setRole] = useState<'editor' | 'member'>('member');
  const [error, setError] = useState<string | null>(null);
  const [inviteUrl, setInviteUrl] = useState<string | null>(null);
  const [copied, setCopied] = useState(false);
  const [friendFilter, setFriendFilter] = useState('');
  const [invitedFriendIds, setInvitedFriendIds] = useState<string[]>([]);

  const membersKey = ['trips', 'members', trip.id];

  const { data, isLoading, isError, refetch } = useQuery({
    queryKey: membersKey,
    queryFn: () => fetchTripMembersApi(trip.id),
  });

  const { data: friendsData } = useQuery({
    queryKey: FRIENDS_QUERY_KEY,
    queryFn: fetchFriendsApi,
    enabled: isOwner,
    retry: false,
  });

  const inviteFriendMutation = useMutation({
    mutationFn: (params: { userId: string; name: string }) =>
      inviteFriendToTripApi(trip.id, params.userId),
    onSuccess: (_data, variables) => {
      setError(null);
      setInvitedFriendIds((prev) =>
        prev.includes(variables.userId) ? prev : [...prev, variables.userId],
      );
      toast.success(`Đã gửi lời mời chuyến đi tới ${variables.name}.`);
    },
    onError: (err) => setError(sharingErrorMessage(err)),
  });

  const syncTripQueries = () => {
    void queryClient.invalidateQueries({ queryKey: membersKey });
    void queryClient.invalidateQueries({
      queryKey: ['trips', 'detail', trip.id],
    });
    void queryClient.invalidateQueries({ queryKey: ['trips', 'summaries'] });
  };

  const inviteMutation = useMutation({
    mutationFn: () => inviteMemberByEmailApi(trip.id, email.trim(), role),
    onSuccess: () => {
      setEmail('');
      setError(null);
      syncTripQueries();
    },
    onError: (err) => setError(sharingErrorMessage(err)),
  });

  const changeRoleMutation = useMutation({
    mutationFn: (params: {
      memberId: string;
      nextRole: Extract<TripRole, 'editor' | 'member'>;
    }) => changeMemberRoleApi(trip.id, params.memberId, params.nextRole),
    onSuccess: () => {
      setError(null);
      syncTripQueries();
    },
    onError: (err) => setError(sharingErrorMessage(err)),
  });

  const removeMutation = useMutation({
    mutationFn: (params: { memberId: string; isSelf: boolean }) =>
      removeMemberApi(trip.id, params.memberId),
    onSuccess: (_data, variables) => {
      setError(null);
      syncTripQueries();
      if (variables.isSelf) {
        navigate('/trips', { replace: true });
      }
    },
    onError: (err) => setError(sharingErrorMessage(err)),
  });

  const createLinkMutation = useMutation({
    mutationFn: () => createInvitationLinkApi(trip.id),
    onSuccess: (created) => {
      setError(null);
      setCopied(false);
      const origin =
        typeof window !== 'undefined' ? window.location.origin : '';
      setInviteUrl(`${origin}/invite/${created.token}`);
      syncTripQueries();
    },
    onError: (err) => setError(sharingErrorMessage(err)),
  });

  const revokeLinkMutation = useMutation({
    mutationFn: () => revokeInvitationLinkApi(trip.id),
    onSuccess: () => {
      setError(null);
      setInviteUrl(null);
      setCopied(false);
      syncTripQueries();
    },
    onError: (err) => setError(sharingErrorMessage(err)),
  });

  const handleInviteSubmit = (event: FormEvent) => {
    event.preventDefault();
    setError(null);
    if (!email.trim()) {
      return;
    }
    inviteMutation.mutate();
  };

  const handleCopyLink = async () => {
    if (!inviteUrl || !navigator.clipboard) {
      return;
    }
    await navigator.clipboard.writeText(inviteUrl);
    setCopied(true);
    window.setTimeout(() => setCopied(false), 2000);
  };

  const members = useMemo(() => data?.members ?? [], [data?.members]);
  const expiresAt = data?.invitationExpiresAt ?? null;
  const acceptedFriends = useMemo(
    () => (Array.isArray(friendsData?.friends) ? friendsData.friends : []),
    [friendsData?.friends],
  );
  const invitableFriends = useMemo(() => {
    const memberIds = new Set(members.map((member) => member.userId));
    const query = friendFilter.trim().toLowerCase();
    return acceptedFriends.filter((friend) => {
      if (memberIds.has(friend.userId)) {
        return false;
      }
      return !query || friend.name.toLowerCase().includes(query);
    });
  }, [acceptedFriends, members, friendFilter]);

  return (
    <div className="grid grid-cols-1 gap-6 lg:grid-cols-[minmax(0,1.15fr)_minmax(0,0.85fr)]">
      <section className="tb-card min-w-0 rounded-2xl p-5">
        <div className="flex items-start justify-between gap-3 border-b border-black/6 pb-3.5">
          <div className="min-w-0">
            <h2 className="text-base leading-[1.3] font-semibold text-balance text-ink">
              Thành viên chuyến đi
            </h2>
            <p className="mt-1 max-w-[60ch] text-xs leading-normal text-pretty text-ink-muted">
              Người có quyền Chỉnh sửa được thêm/sửa/kéo thả lịch trình; Chỉ xem
              lịch trình vẫn tự tick checklist của mình và nhập khoản chi cá
              nhân.
            </p>
          </div>
          <span className="shrink-0 font-mono text-xs whitespace-nowrap text-ink-muted tabular-nums">
            {members.length} người
          </span>
        </div>

        {error ? (
          <div
            role="alert"
            className="mt-4 flex items-start gap-2 rounded-lg border border-danger/20 bg-danger-soft px-3.5 py-2.5 text-xs leading-normal text-pretty text-danger"
          >
            <AlertCircle
              className="mt-0.5 size-3.5 shrink-0"
              strokeWidth={1.75}
              aria-hidden="true"
            />
            <span>{error}</span>
          </div>
        ) : null}

        {isLoading ? (
          <p className="mt-4 text-sm text-ink-muted">
            Đang tải danh sách thành viên
          </p>
        ) : isError ? (
          <div className="mt-4 flex items-center gap-3 text-sm text-danger">
            <span>Không tải được danh sách thành viên.</span>
            <button
              type="button"
              onClick={() => void refetch()}
              className="underline [text-underline-position:from-font] decoration-from-font"
            >
              Thử lại
            </button>
          </div>
        ) : (
          <ul className="mt-4 divide-y divide-black/6">
            {members.map((member) => (
              <li
                key={member.userId}
                className="flex flex-wrap items-center justify-between gap-3 py-3 first:pt-0 last:pb-0"
              >
                <div className="flex min-w-0 items-center gap-3">
                  <UserAvatar
                    name={member.name}
                    avatarUrl={member.avatarUrl}
                    size="sm"
                  />
                  <div className="min-w-0">
                    <p className="flex items-center gap-2 text-sm font-medium text-ink">
                      <span className="truncate">{member.name}</span>
                      {member.isYou ? (
                        <span className="shrink-0 rounded bg-subtle px-1.5 py-0.5 text-[11px] font-normal whitespace-nowrap text-ink-secondary">
                          Bạn
                        </span>
                      ) : null}
                    </p>
                    <p className="mt-0.5 text-xs text-ink-muted">
                      {tripRoleLabel(member.role)}
                    </p>
                  </div>
                </div>

                <div className="flex shrink-0 items-center gap-2">
                  {isOwner && member.role !== 'owner' ? (
                    <>
                      <select
                        aria-label={`Vai trò của ${member.name}`}
                        value={member.role}
                        disabled={changeRoleMutation.isPending}
                        onChange={(event) =>
                          changeRoleMutation.mutate({
                            memberId: member.userId,
                            nextRole: event.target.value as 'editor' | 'member',
                          })
                        }
                        className="rounded-lg border border-black/15 bg-surface px-2.5 py-1.5 text-base text-ink focus:border-accent focus:outline-none sm:text-xs"
                      >
                        <option value="editor">Chỉnh sửa</option>
                        <option value="member">Chỉ xem lịch trình</option>
                      </select>
                      <button
                        type="button"
                        disabled={removeMutation.isPending}
                        onClick={() =>
                          removeMutation.mutate({
                            memberId: member.userId,
                            isSelf: false,
                          })
                        }
                        aria-label={`Xoá ${member.name}`}
                        className="rounded-md p-1.5 text-ink-muted transition-colors hover:bg-danger-soft hover:text-danger"
                      >
                        <Trash2
                          className="size-3.5 shrink-0"
                          strokeWidth={1.6}
                          aria-hidden="true"
                        />
                      </button>
                    </>
                  ) : null}

                  {!isOwner && member.isYou ? (
                    <button
                      type="button"
                      disabled={removeMutation.isPending}
                      onClick={() =>
                        removeMutation.mutate({
                          memberId: member.userId,
                          isSelf: true,
                        })
                      }
                      className="inline-flex items-center gap-1.5 rounded-lg border border-danger/25 bg-surface py-1.5 ps-2.5 pe-3 text-xs font-medium text-danger transition-colors hover:bg-danger-soft"
                    >
                      <LogOut
                        className="size-3.5 shrink-0"
                        strokeWidth={1.75}
                        aria-hidden="true"
                      />
                      <span>Rời chuyến đi</span>
                    </button>
                  ) : null}
                </div>
              </li>
            ))}
          </ul>
        )}
      </section>

      <aside className="min-w-0 space-y-4">
        {isOwner ? (
          <>
            <section className="tb-card rounded-2xl p-5">
              <div className="flex items-center justify-between gap-2">
                <div className="flex items-center gap-2 text-sm font-semibold text-ink">
                  <Users
                    className="size-4 shrink-0 text-accent"
                    strokeWidth={1.75}
                    aria-hidden="true"
                  />
                  <h2>Mời nhanh từ bạn bè</h2>
                </div>
                <Link
                  to="/friends"
                  className="text-xs font-medium text-accent hover:text-accent-hover"
                >
                  Quản lý bạn bè
                </Link>
              </div>
              <p className="mt-1 text-xs leading-normal text-pretty text-ink-muted">
                Gửi lời mời chuyến đi (hạn 7 ngày) để bạn bè xác nhận tham gia.
              </p>

              {acceptedFriends.length === 0 ? (
                <p className="mt-3 text-xs text-ink-muted">
                  Bạn chưa kết nối bạn bè nào. Hãy kết bạn ở mục{' '}
                  <Link
                    to="/friends"
                    className="font-medium text-accent underline [text-underline-position:from-font] decoration-from-font"
                  >
                    Bạn bè
                  </Link>{' '}
                  để mời nhanh chỉ với 1 chạm.
                </p>
              ) : (
                <div className="mt-3.5 space-y-3">
                  {acceptedFriends.length >= 4 ? (
                    <div className="relative">
                      <Search
                        className="pointer-events-none absolute top-1/2 start-2.5 size-3.5 -translate-y-1/2 text-ink-muted"
                        strokeWidth={1.75}
                        aria-hidden="true"
                      />
                      <input
                        type="text"
                        value={friendFilter}
                        onChange={(event) =>
                          setFriendFilter(event.target.value)
                        }
                        placeholder="Lọc nhanh tên bạn bè…"
                        aria-label="Lọc tên bạn bè để mời"
                        className="w-full rounded-lg border border-black/15 bg-surface py-1.5 ps-8 pe-3 text-base text-ink placeholder:text-ink-muted focus:border-accent focus:outline-none sm:text-xs"
                      />
                    </div>
                  ) : null}

                  {invitableFriends.length === 0 ? (
                    <p className="text-xs text-ink-muted">
                      {friendFilter.trim()
                        ? 'Không có bạn bè phù hợp với từ khóa.'
                        : 'Tất cả bạn bè của bạn đều đã tham gia chuyến đi này.'}
                    </p>
                  ) : (
                    <ul className="max-h-56 divide-y divide-black/6 overflow-y-auto overscroll-contain">
                      {invitableFriends.map((friend) => {
                        const alreadyInvited = invitedFriendIds.includes(
                          friend.userId,
                        );
                        return (
                          <li
                            key={friend.userId}
                            className="flex items-center justify-between gap-2.5 py-2 first:pt-0 last:pb-0"
                          >
                            <div className="flex min-w-0 items-center gap-2.5">
                              <UserAvatar
                                name={friend.name}
                                avatarUrl={friend.avatarUrl}
                                size="xs"
                              />
                              <span className="truncate text-xs font-medium text-ink">
                                {friend.name}
                              </span>
                            </div>

                            {alreadyInvited ? (
                              <span className="inline-flex shrink-0 items-center gap-1 rounded-full bg-success-soft px-2.5 py-1 text-[11px] font-medium text-success">
                                <Check
                                  className="size-3 shrink-0"
                                  strokeWidth={2}
                                  aria-hidden="true"
                                />
                                <span>Đã gửi lời mời</span>
                              </span>
                            ) : (
                              <button
                                type="button"
                                disabled={inviteFriendMutation.isPending}
                                onClick={() =>
                                  inviteFriendMutation.mutate({
                                    userId: friend.userId,
                                    name: friend.name,
                                  })
                                }
                                className="shrink-0 rounded-lg border border-accent/30 bg-accent-soft/60 px-2.5 py-1 text-xs font-medium text-accent-hover transition-colors hover:bg-accent hover:text-white disabled:opacity-60"
                              >
                                Mời bạn
                              </button>
                            )}
                          </li>
                        );
                      })}
                    </ul>
                  )}
                </div>
              )}
            </section>

            <section className="tb-card rounded-2xl p-5">
              <div className="flex items-center gap-2 text-sm font-semibold text-ink">
                <UserPlus
                  className="size-4 shrink-0 text-accent"
                  strokeWidth={1.75}
                  aria-hidden="true"
                />
                <h2>Mời trực tiếp qua email</h2>
              </div>
              <p className="mt-1 text-xs leading-normal text-pretty text-ink-muted">
                Thêm ngay người đã có tài khoản TravelBag và chọn sẵn quyền.
              </p>

              <form onSubmit={handleInviteSubmit} className="mt-4 space-y-3">
                <input
                  type="email"
                  required
                  value={email}
                  onChange={(event) => setEmail(event.target.value)}
                  placeholder="banbe@example.com"
                  aria-label="Email người được mời"
                  className="w-full rounded-lg border border-black/15 bg-surface px-3 py-2 text-base text-ink placeholder:text-ink-muted focus:border-accent focus:outline-none focus:ring-2 focus:ring-accent/20 sm:text-sm"
                />

                <div className="flex gap-2">
                  <select
                    aria-label="Chọn quyền cho thành viên mới"
                    value={role}
                    onChange={(event) =>
                      setRole(event.target.value as 'editor' | 'member')
                    }
                    className="min-w-0 flex-1 rounded-lg border border-black/15 bg-surface px-3 py-2 text-base text-ink focus:border-accent focus:outline-none sm:text-sm"
                  >
                    <option value="member">Chỉ xem lịch trình</option>
                    <option value="editor">Chỉnh sửa lịch trình</option>
                  </select>

                  <button
                    type="submit"
                    disabled={inviteMutation.isPending}
                    className="shrink-0 rounded-lg bg-accent px-4 py-2 text-sm font-medium text-white transition-colors hover:bg-accent-hover disabled:opacity-60"
                  >
                    {inviteMutation.isPending ? 'Đang thêm' : 'Mời'}
                  </button>
                </div>
              </form>
            </section>

            <section className="tb-card rounded-2xl p-5">
              <div className="flex items-center gap-2 text-sm font-semibold text-ink">
                <Link2
                  className="size-4 shrink-0 text-accent"
                  strokeWidth={1.75}
                  aria-hidden="true"
                />
                <h2>Liên kết mời nhóm (7 ngày)</h2>
              </div>
              <p className="mt-1 text-xs leading-normal text-pretty text-ink-muted">
                Gửi qua Zalo/Messenger để bạn bè xem trước chuyến đi và tham gia
                nhanh với vai trò Chỉ xem lịch trình (bạn có thể nâng lên Chỉnh
                sửa sau).
              </p>

              {inviteUrl ? (
                <div className="mt-4 space-y-2.5">
                  <div className="flex items-center gap-2">
                    <input
                      type="text"
                      readOnly
                      value={inviteUrl}
                      aria-label="Liên kết mời"
                      className="min-w-0 w-full rounded-lg border border-black/15 bg-paper px-3 py-2 font-mono text-base text-ink sm:text-xs"
                    />
                    <button
                      type="button"
                      onClick={() => void handleCopyLink()}
                      className="inline-flex shrink-0 items-center gap-1.5 rounded-lg border border-black/12 bg-surface py-2 ps-2.5 pe-3 text-xs font-medium text-ink transition-colors hover:bg-subtle"
                    >
                      {copied ? (
                        <>
                          <Check
                            className="size-3.5 shrink-0 text-success"
                            strokeWidth={2}
                            aria-hidden="true"
                          />
                          <span>Đã chép</span>
                        </>
                      ) : (
                        <>
                          <Copy
                            className="size-3.5 shrink-0"
                            strokeWidth={1.6}
                            aria-hidden="true"
                          />
                          <span>Sao chép</span>
                        </>
                      )}
                    </button>
                  </div>
                </div>
              ) : null}

              {expiresAt ? (
                <p className="mt-3 font-mono text-xs text-ink-muted tabular-nums">
                  Liên kết hiện tại có hiệu lực đến{' '}
                  {formatDateVi(expiresAt.slice(0, 10))}
                </p>
              ) : null}

              <div className="mt-4 flex flex-wrap gap-2">
                <button
                  type="button"
                  disabled={createLinkMutation.isPending}
                  onClick={() => createLinkMutation.mutate()}
                  className="rounded-lg bg-ink px-3.5 py-2 text-xs font-medium text-white transition-colors hover:bg-ink/90 disabled:opacity-60"
                >
                  {expiresAt ? 'Tạo link mời mới' : 'Tạo link mời'}
                </button>
                {expiresAt ? (
                  <button
                    type="button"
                    disabled={revokeLinkMutation.isPending}
                    onClick={() => revokeLinkMutation.mutate()}
                    className="rounded-lg border border-black/12 bg-surface px-3.5 py-2 text-xs font-medium text-danger transition-colors hover:bg-danger-soft disabled:opacity-60"
                  >
                    Thu hồi link
                  </button>
                ) : null}
              </div>
            </section>
          </>
        ) : (
          <section className="tb-card rounded-2xl p-5 text-sm leading-normal text-pretty text-ink-secondary">
            Chỉ chủ chuyến đi mới có thể mời thành viên mới, đổi vai trò hoặc
            tạo liên kết mời.
          </section>
        )}
      </aside>
    </div>
  );
};
