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
    <div className="min-h-screen bg-[#F7F6F2] text-[#1A1917]">
      <header className="sticky top-0 z-20 border-b border-black/8 bg-[#F7F6F2]/95 backdrop-blur-xs">
        <div className="mx-auto flex h-14 max-w-6xl items-center justify-between px-4 sm:px-6">
          <div className="flex items-center gap-6">
            <Link to="/trips" className="flex items-center gap-2.5">
              <span className="flex h-7 w-7 items-center justify-center rounded-lg bg-[#C2410C] text-white">
                <Compass className="h-4 w-4" strokeWidth={1.7} />
              </span>
              <span className="text-sm font-semibold tracking-tight text-[#1A1917]">
                TravelBag
              </span>
            </Link>

            <nav aria-label="Điều hướng chính" className="hidden sm:flex">
              <Link
                to="/trips"
                className="rounded-md px-2.5 py-1.5 text-sm font-medium text-[#1A1917] transition-colors hover:bg-black/5"
              >
                Chuyến đi
              </Link>
            </nav>
          </div>

          <div className="flex items-center gap-3">
            <NotificationBell />
            {user ? (
              <span className="hidden max-w-[220px] truncate text-xs text-[#57534E] sm:inline">
                {user.email}
              </span>
            ) : null}
            <button
              type="button"
              onClick={handleLogout}
              className="inline-flex items-center gap-1.5 rounded-lg border border-black/10 bg-white px-3 py-1.5 text-xs font-medium text-[#1A1917] transition-colors hover:bg-[#EFEDE6]"
            >
              <LogOut
                className="h-3.5 w-3.5 text-[#57534E]"
                strokeWidth={1.6}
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
