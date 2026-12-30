import { ArrowLeft, Compass } from 'lucide-react';
import { useEffect, type ReactNode } from 'react';
import { Link } from 'react-router-dom';
import { useAuth } from '../auth/auth-store';
import { PublicFooter } from '../landing/public-footer';

const DEFAULT_TITLE = 'TravelBag — Lên lịch trình du lịch nhóm';

export const LegalLayout = ({
  pageTitle,
  heading,
  updatedAt,
  siblingLink,
  children,
}: {
  pageTitle: string;
  heading: string;
  updatedAt: string;
  siblingLink: { to: string; label: string };
  children: ReactNode;
}) => {
  const { user } = useAuth();

  useEffect(() => {
    document.title = `${pageTitle} · TravelBag`;
    document.documentElement.scrollTop = 0;
    return () => {
      document.title = DEFAULT_TITLE;
    };
  }, [pageTitle]);

  return (
    <div className="flex min-h-dvh flex-col bg-paper text-ink">
      <header className="sticky top-0 z-20 border-b border-black/8 bg-paper/95 backdrop-blur-xs">
        <div className="mx-auto flex h-14 max-w-6xl items-center justify-between gap-4 px-4 sm:px-6">
          <Link to="/" className="flex shrink-0 items-center gap-2">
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

          <div className="flex shrink-0 items-center gap-2">
            {user ? (
              <Link
                to="/trips"
                className="inline-flex h-9 items-center gap-1.5 rounded-lg bg-accent px-3.5 text-xs font-medium text-white transition-colors hover:bg-accent-hover sm:text-sm"
              >
                Mở chuyến đi
              </Link>
            ) : (
              <>
                <Link
                  to="/login"
                  className="inline-flex h-9 items-center rounded-lg px-3 text-xs font-medium text-ink-secondary transition-colors hover:bg-black/5 hover:text-ink sm:text-sm"
                >
                  Đăng nhập
                </Link>
                <Link
                  to="/register"
                  className="inline-flex h-9 items-center rounded-lg bg-accent px-3.5 text-xs font-medium text-white transition-colors hover:bg-accent-hover sm:text-sm"
                >
                  Tạo tài khoản
                </Link>
              </>
            )}
          </div>
        </div>
      </header>

      <main className="mx-auto w-full max-w-3xl flex-1 px-4 py-12 sm:px-6 sm:py-16">
        <div className="flex flex-wrap items-center justify-between gap-3">
          <Link
            to="/"
            className="inline-flex items-center gap-1.5 text-xs font-medium text-ink-secondary transition-colors hover:text-ink"
          >
            <ArrowLeft
              className="size-3.5 shrink-0"
              strokeWidth={1.75}
              aria-hidden="true"
            />
            <span>Về trang chủ</span>
          </Link>

          <Link
            to={siblingLink.to}
            className="text-xs font-medium text-accent transition-colors hover:text-accent-hover"
          >
            {siblingLink.label}
          </Link>
        </div>

        <header className="mt-6 border-b border-black/8 pb-6">
          <h1 className="font-display text-3xl leading-[1.15] font-medium tracking-[-0.02em] text-balance text-ink sm:text-4xl">
            {heading}
          </h1>
          <p className="mt-2 font-mono text-xs text-ink-muted tabular-nums">
            Cập nhật lần cuối: {updatedAt}
          </p>
        </header>

        <article className="mt-8 space-y-8 text-sm leading-relaxed text-ink-secondary">
          {children}
        </article>
      </main>

      <PublicFooter />
    </div>
  );
};
