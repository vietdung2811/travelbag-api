import { Compass, Mail } from 'lucide-react';
import { Link } from 'react-router-dom';
import { CONTACT_EMAIL } from '../../lib/site-config';
import { useAuth } from '../auth/auth-store';

export const PublicFooter = () => {
  const { user } = useAuth();

  return (
    <footer className="border-t border-black/8 bg-surface/50">
      <div className="mx-auto max-w-6xl px-4 py-12 sm:px-6">
        <div className="grid grid-cols-1 gap-8 sm:grid-cols-2 lg:grid-cols-12">
          <div className="space-y-3 sm:col-span-2 lg:col-span-5">
            <Link to="/" className="inline-flex items-center gap-2">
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
            <p className="max-w-sm text-sm leading-relaxed text-pretty text-ink-secondary">
              Ứng dụng lên kế hoạch du lịch theo nhóm: cộng tác lịch trình theo
              ngày, tối ưu lộ trình trên bản đồ, lưu kho vé đặt chỗ và chia chi
              phí rõ ràng.
            </p>
            <p className="text-xs text-ink-muted">
              Dùng trực tiếp trên trình duyệt hoặc cài đặt như ứng dụng (PWA).
            </p>
          </div>

          <div className="space-y-3 lg:col-span-2">
            <h2 className="text-xs font-semibold text-ink">Khám phá</h2>
            <ul className="space-y-2 text-sm text-ink-secondary">
              <li>
                <Link
                  to="/#tinh-nang"
                  className="transition-colors hover:text-ink"
                >
                  Tính năng
                </Link>
              </li>
              <li>
                <Link
                  to="/#cach-hoat-dong"
                  className="transition-colors hover:text-ink"
                >
                  Cách hoạt động
                </Link>
              </li>
              <li>
                <Link
                  to="/#cau-hoi"
                  className="transition-colors hover:text-ink"
                >
                  Câu hỏi thường gặp
                </Link>
              </li>
              {user ? (
                <li>
                  <Link
                    to="/trips"
                    className="transition-colors hover:text-ink"
                  >
                    Mở chuyến đi
                  </Link>
                </li>
              ) : (
                <>
                  <li>
                    <Link
                      to="/login"
                      className="transition-colors hover:text-ink"
                    >
                      Đăng nhập
                    </Link>
                  </li>
                  <li>
                    <Link
                      to="/register"
                      className="transition-colors hover:text-ink"
                    >
                      Tạo tài khoản
                    </Link>
                  </li>
                </>
              )}
            </ul>
          </div>

          <div className="space-y-3 lg:col-span-2">
            <h2 className="text-xs font-semibold text-ink">Pháp lý</h2>
            <ul className="space-y-2 text-sm text-ink-secondary">
              <li>
                <Link
                  to="/privacy"
                  className="transition-colors hover:text-ink"
                >
                  Chính sách bảo mật
                </Link>
              </li>
              <li>
                <Link to="/terms" className="transition-colors hover:text-ink">
                  Điều khoản sử dụng
                </Link>
              </li>
            </ul>
          </div>

          <div className="space-y-3 lg:col-span-3">
            <h2 className="text-xs font-semibold text-ink">
              Liên hệ &amp; hỗ trợ
            </h2>
            <p className="text-sm leading-relaxed text-pretty text-ink-secondary">
              Cần hỗ trợ tài khoản, báo lỗi hoặc góp ý tính năng cho TravelBag?
            </p>
            <a
              href={`mailto:${CONTACT_EMAIL}`}
              className="inline-flex items-center gap-2 text-sm font-medium text-accent transition-colors hover:text-accent-hover"
            >
              <Mail
                className="size-4 shrink-0"
                strokeWidth={1.75}
                aria-hidden="true"
              />
              <span className="break-all">{CONTACT_EMAIL}</span>
            </a>
          </div>
        </div>

        <div className="mt-10 flex flex-col items-start justify-between gap-3 border-t border-black/8 pt-6 text-xs text-ink-muted sm:flex-row sm:items-center">
          <p>© 2026 TravelBag</p>
          <p className="text-pretty">
            Dữ liệu bản đồ{' '}
            <a
              href="https://www.openstreetmap.org/copyright"
              target="_blank"
              rel="noreferrer noopener"
              className="underline decoration-black/20 underline-offset-2 transition-colors hover:text-ink"
            >
              © OpenStreetMap
            </a>{' '}
            · Thời tiết bởi{' '}
            <a
              href="https://open-meteo.com/"
              target="_blank"
              rel="noreferrer noopener"
              className="underline decoration-black/20 underline-offset-2 transition-colors hover:text-ink"
            >
              Open-Meteo
            </a>
          </p>
        </div>
      </div>
    </footer>
  );
};
