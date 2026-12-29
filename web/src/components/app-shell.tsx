import { Compass, LogOut } from 'lucide-react';
import type { ReactNode } from 'react';
import { Link, useNavigate } from 'react-router-dom';
import { useAuth } from '../features/auth/auth-store';
import { NotificationBell } from '../features/notifications/notification-bell';

export const AppShell = ({ children }: { children: ReactNode }) => {
  const { user, logout } = useAuth();
  const navigate = useNavigate();

  const handleLogout = async () => {
    await logout();
    navigate('/login', { replace: true });
  };

  return (
    <div className="min-h-dvh bg-paper text-ink">
      <header className="sticky top-0 z-20 border-b border-black/8 bg-paper/95 backdrop-blur-xs">
        <div className="mx-auto flex h-14 max-w-6xl items-center justify-between gap-4 px-4 sm:px-6">
          <div className="flex min-w-0 items-center gap-6">
            <Link to="/trips" className="flex shrink-0 items-center gap-2.5">
              <span className="flex size-7 shrink-0 items-center justify-center rounded-lg bg-accent text-white">
                <Compass
                  className="size-4 shrink-0"
                  strokeWidth={2}
                  absoluteStrokeWidth
                  aria-hidden="true"
                />
              </span>
              <span className="text-sm font-semibold text-ink">TravelBag</span>
            </Link>

            <nav aria-label="Điều hướng chính" className="hidden sm:flex">
              <Link
                to="/trips"
                className="rounded-lg px-2.5 py-1.5 text-sm font-medium text-ink transition-colors hover:bg-black/5"
              >
                Chuyến đi
              </Link>
            </nav>
          </div>

          <div className="flex shrink-0 items-center gap-3">
            <NotificationBell />
            {user ? (
              <span className="hidden max-w-[220px] truncate text-xs text-ink-secondary sm:inline">
                {user.email}
              </span>
            ) : null}
            <button
              type="button"
              onClick={handleLogout}
              className="inline-flex shrink-0 items-center gap-1.5 rounded-lg border border-black/10 bg-surface py-1.5 ps-2.5 pe-3 text-xs font-medium text-ink transition-colors hover:bg-subtle"
            >
              <LogOut
                className="size-3.5 shrink-0 text-ink-secondary"
                strokeWidth={1.75}
                absoluteStrokeWidth
                aria-hidden="true"
              />
              <span>Đăng xuất</span>
            </button>
          </div>
        </div>
      </header>

      <main className="mx-auto max-w-6xl px-4 py-8 sm:px-6">{children}</main>
    </div>
  );
};
