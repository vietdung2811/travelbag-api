import { useQuery } from '@tanstack/react-query';
import { Compass, Download, LogOut, Users, WifiOff } from 'lucide-react';
import type { ReactNode } from 'react';
import { Link, useLocation, useNavigate } from 'react-router-dom';
import { useAuth } from '../features/auth/auth-store';
import {
  FRIENDS_QUERY_KEY,
  TRIP_INVITATIONS_QUERY_KEY,
  fetchFriendsApi,
  fetchTripInvitationsApi,
} from '../features/friends/friends-api';
import { NotificationBell } from '../features/notifications/notification-bell';
import {
  PROFILE_QUERY_KEY,
  fetchMyProfileApi,
} from '../features/profile/profile-api';
import { UserAvatar } from '../features/profile/user-avatar';
import { usePwaStatus } from '../lib/use-pwa-status';

export const AppShell = ({ children }: { children: ReactNode }) => {
  const { user, logout } = useAuth();
  const navigate = useNavigate();
  const location = useLocation();
  const { isOnline, canInstall, promptInstall } = usePwaStatus();

  const { data: profile } = useQuery({
    queryKey: [...PROFILE_QUERY_KEY, user?.id ?? 'anonymous'],
    queryFn: fetchMyProfileApi,
    enabled: Boolean(user),
    staleTime: 5 * 60_000,
    retry: false,
  });

  const { data: friendsData } = useQuery({
    queryKey: [...FRIENDS_QUERY_KEY, user?.id ?? 'anonymous'],
    queryFn: fetchFriendsApi,
    enabled: Boolean(user),
    staleTime: 60_000,
    retry: false,
  });

  const { data: tripInvitations } = useQuery({
    queryKey: [...TRIP_INVITATIONS_QUERY_KEY, user?.id ?? 'anonymous'],
    queryFn: fetchTripInvitationsApi,
    enabled: Boolean(user),
    staleTime: 60_000,
    retry: false,
  });

  const handleLogout = async () => {
    await logout();
    navigate('/login', { replace: true });
  };

  const incomingCount = Array.isArray(friendsData?.incoming)
    ? friendsData.incoming.length
    : 0;
  const invitationsCount = Array.isArray(tripInvitations)
    ? tripInvitations.length
    : 0;
  const pendingCount = incomingCount + invitationsCount;
  const displayLabel =
    profile?.displayName ?? user?.email.split('@')[0] ?? 'Hồ sơ';
  const isTripsActive = location.pathname.startsWith('/trips');
  const isFriendsActive = location.pathname.startsWith('/friends');
  const isProfileActive = location.pathname.startsWith('/profile');

  return (
    <div className="min-h-dvh bg-paper text-ink">
      <header className="sticky top-0 z-20 border-b border-black/8 bg-paper/95 backdrop-blur-xs">
        <div className="mx-auto flex h-14 max-w-6xl items-center justify-between gap-2 px-4 sm:gap-4 sm:px-6">
          <div className="flex min-w-0 items-center gap-2 sm:gap-5">
            <Link to="/trips" className="flex shrink-0 items-center gap-2">
              <span className="flex size-7 shrink-0 items-center justify-center rounded-lg bg-accent text-white">
                <Compass
                  className="size-4 shrink-0"
                  strokeWidth={2}
                  absoluteStrokeWidth
                  aria-hidden="true"
                />
              </span>
              <span className="hidden text-sm font-semibold text-ink sm:inline">
                TravelBag
              </span>
            </Link>

            <nav
              aria-label="Điều hướng chính"
              className="flex items-center gap-1"
            >
              <Link
                to="/trips"
                aria-current={isTripsActive ? 'page' : undefined}
                className={`rounded-lg px-2.5 py-1.5 text-xs font-medium whitespace-nowrap transition-colors sm:text-sm ${
                  isTripsActive
                    ? 'bg-black/6 text-ink'
                    : 'text-ink-secondary hover:bg-black/5 hover:text-ink'
                }`}
              >
                Chuyến đi
              </Link>
              <Link
                to="/friends"
                aria-current={isFriendsActive ? 'page' : undefined}
                className={`inline-flex items-center gap-1.5 rounded-lg px-2.5 py-1.5 text-xs font-medium whitespace-nowrap transition-colors sm:text-sm ${
                  isFriendsActive
                    ? 'bg-black/6 text-ink'
                    : 'text-ink-secondary hover:bg-black/5 hover:text-ink'
                }`}
              >
                <Users
                  className="hidden size-3.5 shrink-0 sm:inline"
                  strokeWidth={1.75}
                  aria-hidden="true"
                />
                <span>Bạn bè</span>
                {pendingCount > 0 ? (
                  <span
                    data-testid="friends-nav-badge"
                    className="inline-flex min-w-[18px] items-center justify-center rounded-full bg-accent px-1 font-mono text-[10px] font-semibold text-white tabular-nums"
                  >
                    {pendingCount > 99 ? '99+' : pendingCount}
                  </span>
                ) : null}
              </Link>
            </nav>
          </div>

          <div className="flex shrink-0 items-center gap-2 sm:gap-2.5">
            {canInstall ? (
              <button
                type="button"
                onClick={() => void promptInstall()}
                aria-label="Cài ứng dụng TravelBag"
                className="inline-flex shrink-0 items-center gap-1.5 rounded-lg border border-accent/30 bg-accent-soft px-2.5 py-1.5 text-xs font-medium text-accent-hover transition-colors hover:bg-accent hover:text-white"
              >
                <Download
                  className="size-3.5 shrink-0"
                  strokeWidth={1.85}
                  aria-hidden="true"
                />
                <span className="hidden sm:inline">Cài app</span>
              </button>
            ) : null}
            <NotificationBell />
            {user ? (
              <Link
                to="/profile"
                aria-label="Hồ sơ cá nhân"
                aria-current={isProfileActive ? 'page' : undefined}
                className={`inline-flex max-w-[180px] items-center gap-2 rounded-lg border px-2 py-1 text-xs font-medium transition-colors sm:max-w-[220px] ${
                  isProfileActive
                    ? 'border-accent/40 bg-accent-soft/60 text-ink'
                    : 'border-black/10 bg-surface text-ink hover:bg-subtle'
                }`}
              >
                <UserAvatar
                  name={displayLabel}
                  avatarUrl={profile?.avatarUrl}
                  size="xs"
                />
                <span className="hidden truncate sm:inline">
                  {displayLabel}
                </span>
              </Link>
            ) : null}
            <button
              type="button"
              onClick={handleLogout}
              aria-label="Đăng xuất"
              className="inline-flex shrink-0 items-center gap-1.5 rounded-lg border border-black/10 bg-surface p-1.5 text-xs font-medium text-ink transition-colors hover:bg-subtle sm:py-1.5 sm:ps-2.5 sm:pe-3"
            >
              <LogOut
                className="size-3.5 shrink-0 text-ink-secondary"
                strokeWidth={1.75}
                absoluteStrokeWidth
                aria-hidden="true"
              />
              <span className="sr-only sm:not-sr-only">Đăng xuất</span>
            </button>
          </div>
        </div>
      </header>

      {!isOnline ? (
        <div
          role="status"
          data-testid="offline-banner"
          className="border-b border-accent/20 bg-accent-soft/90 text-accent-hover"
        >
          <div className="mx-auto flex max-w-6xl items-center gap-2 px-4 py-2 text-xs leading-normal sm:px-6">
            <WifiOff
              className="size-3.5 shrink-0"
              strokeWidth={1.85}
              aria-hidden="true"
            />
            <span>
              Bạn đang ngoại tuyến (Offline) — Đang hiển thị dữ liệu đã lưu gần
              nhất. Thao tác chỉnh sửa sẽ tự mở lại khi có mạng.
            </span>
          </div>
        </div>
      ) : null}

      <main className="mx-auto max-w-6xl px-4 py-8 sm:px-6">{children}</main>
    </div>
  );
};
