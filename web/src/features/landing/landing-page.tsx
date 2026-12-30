import {
  ArrowRight,
  CalendarCheck,
  CheckCircle2,
  ClipboardList,
  CloudSun,
  Compass,
  MapPin,
  Receipt,
  Route,
  Ticket,
  WifiOff,
} from 'lucide-react';
import { Link } from 'react-router-dom';
import { useAuth } from '../auth/auth-store';

const PREVIEW_STOPS = [
  {
    order: 1,
    time: '08:00 – 09:00',
    name: 'Quán bánh căn Nhà Chung',
    area: 'Phường 3, Đà Lạt',
    leg: '2,1 km · 6 phút',
  },
  {
    order: 2,
    time: '09:30 – 11:00',
    name: 'Hồ Xuân Hương',
    area: 'Trung tâm thành phố',
    leg: '16,3 km · 32 phút',
  },
  {
    order: 3,
    time: '14:30 – 16:30',
    name: 'Đồi chè Cầu Đất',
    area: 'Xuân Trường, Đà Lạt',
    leg: null,
  },
] as const;

const FEATURES = [
  {
    icon: CalendarCheck,
    title: 'Lịch trình theo ngày đồng bộ trực tiếp',
    description:
      'Cả nhóm cùng thêm địa điểm, kéo thả đổi thứ tự, chốt lịch từng ngày hoặc bật chế độ bình chọn và duyệt thay đổi trước khi áp dụng.',
  },
  {
    icon: Route,
    title: 'Bản đồ và tối ưu tuyến đường thực tế',
    description:
      'Tính quãng đường, thời gian di chuyển theo xe máy, ô tô hoặc đi bộ và gợi ý sắp xếp lại điểm dừng để bớt chạy vòng vèo.',
  },
  {
    icon: CloudSun,
    title: 'Thời tiết từng ngày và đa khu vực',
    description:
      'Tự động gom cụm địa điểm để hiển thị nhiệt độ, xác suất mưa cho từng vùng trong ngày và nhắc chuẩn bị phương án trong nhà.',
  },
  {
    icon: Ticket,
    title: 'Kho vé máy bay, khách sạn và mã QR',
    description:
      'Lưu mã đặt chỗ (PNR) với nút sao chép một chạm, đính kèm tệp PDF hoặc ảnh vé gốc giữ nguyên độ nét để mở nhanh tại sân bay.',
  },
  {
    icon: ClipboardList,
    title: 'Checklist hành lý và album ảnh chung',
    description:
      'Phân công vật dụng cho từng người để không bỏ sót đồ chung, đồng thời gom ảnh kỷ niệm theo bộ và lọc theo tác giả hay địa điểm.',
  },
  {
    icon: Receipt,
    title: 'Ngân sách chuyến đi và chia tiền gọn',
    description:
      'Đặt hạn mức chi tiêu cho cả nhóm, xem biểu đồ tỷ trọng theo danh mục và tự động tối giản số giao dịch cần chuyển khoản.',
  },
] as const;

const STEPS = [
  {
    step: '01',
    title: 'Tạo chuyến đi và mời nhóm',
    detail:
      'Đặt ngày khởi hành, số ngày đi rồi gửi liên kết tham gia hoặc mời trực tiếp từ danh sách bạn bè.',
  },
  {
    step: '02',
    title: 'Cùng hoàn thiện lịch trình và kho vé',
    detail:
      'Tìm địa điểm, tối ưu tuyến đường trên bản đồ, lưu vé máy bay, khách sạn và phân công đồ dùng chung.',
  },
  {
    step: '03',
    title: 'Mở xem ngoại tuyến và chốt chi tiêu',
    detail:
      'Cài thành ứng dụng trên điện thoại để tra cứu lịch trình, mã đặt chỗ khi yếu sóng và cân đối tiền sau chuyến đi.',
  },
] as const;

const FAQS = [
  {
    question: 'TravelBag có miễn phí không?',
    answer:
      'Có. Bạn có thể tạo tài khoản, lên lịch trình theo nhóm, tối ưu tuyến đường, xem thời tiết, lưu kho vé, checklist, album ảnh và chia tiền mà không mất phí sử dụng.',
  },
  {
    question:
      'Khi đi vùng núi hoặc ngoài đảo yếu sóng có xem được lịch trình không?',
    answer:
      'Có. TravelBag hỗ trợ cài đặt như ứng dụng PWA và tự động lưu bản đọc ngoại tuyến cho danh sách chuyến đi, lịch trình từng ngày, kho vé đặt chỗ và checklist trên thiết bị của bạn.',
  },
  {
    question: 'Nhiều người sửa lịch trình cùng lúc có bị mất dữ liệu không?',
    answer:
      'Mọi cập nhật đều dùng cơ chế kiểm tra phiên bản (optimistic lock) và đồng bộ trực tiếp. Chủ chuyến đi cũng có thể chốt từng ngày hoặc bật chế độ đề xuất để cả nhóm bình chọn trước khi áp dụng.',
  },
  {
    question: 'Tính năng chia tiền hỗ trợ những kiểu chia nào?',
    answer:
      'Bạn có thể chia đều, chia theo tỷ lệ phần hoặc nhập số tiền cụ thể cho từng người bằng số nguyên VND, sau đó hệ thống tự tính số lệnh chuyển tiền ít bước nhất để cả nhóm tất toán nhanh.',
  },
] as const;

export const LandingPage = () => {
  const { user } = useAuth();

  return (
    <div className="min-h-dvh bg-paper text-ink">
      <header className="sticky top-0 z-20 border-b border-black/8 bg-paper/95 backdrop-blur-xs">
        <div className="mx-auto flex h-14 max-w-6xl items-center justify-between gap-4 px-4 sm:px-6">
          <Link to="/" className="flex shrink-0 items-center gap-2.5">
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

          <nav
            aria-label="Mục giới thiệu"
            className="hidden items-center gap-6 text-sm text-ink-secondary md:flex"
          >
            <a href="#tinh-nang" className="transition-colors hover:text-ink">
              Tính năng
            </a>
            <a
              href="#cach-hoat-dong"
              className="transition-colors hover:text-ink"
            >
              Cách hoạt động
            </a>
            <a href="#cau-hoi" className="transition-colors hover:text-ink">
              Câu hỏi thường gặp
            </a>
          </nav>

          <div className="flex shrink-0 items-center gap-3">
            {user ? (
              <Link
                to="/trips"
                className="inline-flex items-center gap-1.5 rounded-lg bg-accent px-3.5 py-2 text-xs font-medium text-white transition-colors hover:bg-accent-hover sm:text-sm"
              >
                <span>Mở chuyến đi</span>
                <ArrowRight
                  className="size-3.5 shrink-0"
                  strokeWidth={1.75}
                  aria-hidden="true"
                />
              </Link>
            ) : (
              <>
                <Link
                  to="/login"
                  className="text-xs font-medium text-ink-secondary transition-colors hover:text-ink sm:text-sm"
                >
                  Đăng nhập
                </Link>
                <Link
                  to="/register"
                  className="inline-flex items-center rounded-lg bg-accent px-3.5 py-2 text-xs font-medium text-white transition-colors hover:bg-accent-hover sm:text-sm"
                >
                  Tạo tài khoản
                </Link>
              </>
            )}
          </div>
        </div>
      </header>

      <main>
        <section className="mx-auto max-w-6xl px-4 py-14 sm:px-6 lg:py-24">
          <div className="grid grid-cols-1 items-center gap-12 lg:grid-cols-[minmax(0,1fr)_minmax(0,1.04fr)] lg:gap-14">
            <div className="space-y-6">
              <div className="space-y-4">
                <h1 className="font-display text-4xl leading-[1.08] font-medium tracking-[-0.025em] text-balance text-ink sm:text-[3.125rem]">
                  Lên lịch trình du lịch cho cả nhóm tại một nơi
                </h1>
                <p className="max-w-[46ch] text-base leading-relaxed text-pretty text-ink-secondary">
                  Cùng bạn bè sắp xếp điểm dừng theo ngày, tối ưu tuyến đường
                  trên bản đồ, theo dõi thời tiết từng khu vực, lưu kho vé và
                  chia tiền minh bạch sau mỗi chuyến đi.
                </p>
              </div>

              <div className="flex flex-wrap items-center gap-3">
                <Link
                  to={user ? '/trips' : '/register'}
                  className="inline-flex h-11 items-center justify-center gap-2 rounded-lg bg-accent px-5 text-sm font-medium text-white transition-colors hover:bg-accent-hover"
                >
                  <span>
                    {user ? 'Mở chuyến đi của bạn' : 'Bắt đầu miễn phí'}
                  </span>
                  <ArrowRight
                    className="size-4 shrink-0"
                    strokeWidth={1.75}
                    aria-hidden="true"
                  />
                </Link>
                {!user ? (
                  <Link
                    to="/login"
                    className="inline-flex h-11 items-center justify-center rounded-lg border border-black/12 bg-surface px-5 text-sm font-medium text-ink transition-colors hover:bg-subtle"
                  >
                    Đăng nhập
                  </Link>
                ) : null}
              </div>

              <div className="flex flex-wrap items-center gap-x-5 gap-y-2 pt-2 text-xs text-ink-muted">
                <span className="inline-flex items-center gap-1.5">
                  <CheckCircle2
                    className="size-3.5 shrink-0 text-success"
                    strokeWidth={1.75}
                    aria-hidden="true"
                  />
                  Miễn phí cho nhóm bạn
                </span>
                <span className="inline-flex items-center gap-1.5">
                  <WifiOff
                    className="size-3.5 shrink-0 text-ink-muted"
                    strokeWidth={1.5}
                    aria-hidden="true"
                  />
                  Xem lịch trình và kho vé khi ngoại tuyến
                </span>
              </div>
            </div>

            <div
              aria-label="Xem trước màn hình lịch trình TravelBag"
              className="tb-card rounded-2xl p-5 sm:p-6"
            >
              <div className="flex flex-wrap items-start justify-between gap-3 border-b border-black/8 pb-4">
                <div className="min-w-0">
                  <p className="font-display text-lg leading-snug font-medium text-ink">
                    Đà Lạt 3 ngày cuối tuần
                  </p>
                  <p className="mt-0.5 font-mono text-xs text-ink-muted tabular-nums">
                    18/12/2026 – 20/12/2026 · Ngày 1 · 4 thành viên
                  </p>
                </div>
                <div className="flex shrink-0 flex-wrap items-center gap-2 text-xs">
                  <span className="inline-flex items-center gap-1 rounded-lg bg-subtle px-2 py-1 font-mono text-[11px] font-medium text-ink tabular-nums">
                    <CloudSun
                      className="size-3.5 shrink-0 text-sun"
                      strokeWidth={1.75}
                      aria-hidden="true"
                    />
                    16°–25°C
                  </span>
                  <span className="inline-flex items-center gap-1 rounded-lg bg-subtle px-2 py-1 font-mono text-[11px] font-medium text-ink tabular-nums">
                    <Route
                      className="size-3.5 shrink-0 text-accent"
                      strokeWidth={1.75}
                      aria-hidden="true"
                    />
                    18,4 km · 38 phút
                  </span>
                </div>
              </div>

              <ol className="mt-4 space-y-1.5">
                {PREVIEW_STOPS.map((stop) => (
                  <li key={stop.order} className="space-y-1.5">
                    <div className="flex items-start justify-between gap-3 rounded-xl bg-paper/80 px-3.5 py-2.5">
                      <div className="flex min-w-0 items-start gap-3">
                        <span className="flex size-6 shrink-0 items-center justify-center rounded-full bg-accent-soft font-mono text-xs font-medium text-accent ring-1 ring-accent/25 tabular-nums">
                          {stop.order}
                        </span>
                        <div className="min-w-0">
                          <p className="truncate text-sm font-medium text-ink">
                            {stop.name}
                          </p>
                          <p className="mt-0.5 flex items-center gap-1 text-xs text-ink-muted">
                            <MapPin
                              className="size-3 shrink-0"
                              strokeWidth={1.5}
                              aria-hidden="true"
                            />
                            <span className="truncate">{stop.area}</span>
                          </p>
                        </div>
                      </div>
                      <span className="shrink-0 font-mono text-[11px] text-ink-secondary tabular-nums">
                        {stop.time}
                      </span>
                    </div>
                    {stop.leg ? (
                      <div className="ms-6 border-s-2 border-dashed border-accent/35 py-0.5 ps-3.5 font-mono text-[11px] text-ink-muted tabular-nums">
                        {stop.leg}
                      </div>
                    ) : null}
                  </li>
                ))}
              </ol>

              <div className="mt-4 flex flex-wrap items-center justify-between gap-3 border-t border-black/8 pt-3.5 text-xs">
                <div className="inline-flex items-center gap-2 text-ink-secondary">
                  <Ticket
                    className="size-3.5 shrink-0 text-accent"
                    strokeWidth={1.5}
                    aria-hidden="true"
                  />
                  <span>VN214 · Mã</span>
                  <span className="rounded bg-accent-soft px-1.5 py-0.5 font-mono text-[11px] font-semibold text-accent-hover tabular-nums">
                    8K9P2L
                  </span>
                </div>
                <div className="font-mono text-ink-secondary tabular-nums">
                  Đã chi{' '}
                  <span className="font-medium text-ink">2.450.000 ₫</span> /
                  4.000.000 ₫
                </div>
              </div>
            </div>
          </div>
        </section>

        <section
          id="tinh-nang"
          className="border-t border-black/8 bg-surface/60 py-16 lg:py-20"
        >
          <div className="mx-auto max-w-6xl px-4 sm:px-6">
            <div className="max-w-xl space-y-2">
              <h2 className="font-display text-2xl leading-[1.2] font-medium tracking-[-0.02em] text-balance text-ink sm:text-3xl">
                Mọi thứ cần cho một chuyến đi nhóm, không phải nhảy qua nhiều
                ứng dụng
              </h2>
              <p className="text-sm leading-relaxed text-pretty text-ink-secondary">
                Từ lúc lên ý tưởng, đặt vé, xếp hành lý cho tới lúc tổng kết
                công nợ khi trở về.
              </p>
            </div>

            <div className="mt-10 grid grid-cols-1 gap-4 md:grid-cols-2 lg:grid-cols-3">
              {FEATURES.map((feature) => {
                const Icon = feature.icon;
                return (
                  <article
                    key={feature.title}
                    className="tb-card rounded-2xl p-5"
                  >
                    <span className="flex size-9 items-center justify-center rounded-xl bg-subtle text-accent">
                      <Icon
                        className="size-4 shrink-0"
                        strokeWidth={1.5}
                        absoluteStrokeWidth
                        aria-hidden="true"
                      />
                    </span>
                    <h3 className="mt-4 text-base leading-[1.3] font-semibold text-ink">
                      {feature.title}
                    </h3>
                    <p className="mt-2 text-sm leading-relaxed text-pretty text-ink-secondary">
                      {feature.description}
                    </p>
                  </article>
                );
              })}
            </div>
          </div>
        </section>

        <section
          id="cach-hoat-dong"
          className="mx-auto max-w-6xl px-4 py-16 sm:px-6 lg:py-20"
        >
          <div className="max-w-xl space-y-2">
            <h2 className="font-display text-2xl leading-[1.2] font-medium tracking-[-0.02em] text-balance text-ink sm:text-3xl">
              Ba bước để cả nhóm thống nhất lịch trình
            </h2>
            <p className="text-sm leading-relaxed text-pretty text-ink-secondary">
              Thay thế bảng tính rời rạc và hàng trăm tin nhắn trôi trong nhóm
              chat.
            </p>
          </div>

          <ol className="mt-10 grid grid-cols-1 gap-5 md:grid-cols-3">
            {STEPS.map((item) => (
              <li key={item.step} className="tb-card rounded-2xl p-5">
                <span className="font-mono text-xs font-semibold text-accent tabular-nums">
                  {item.step}
                </span>
                <h3 className="mt-2.5 text-base leading-[1.3] font-semibold text-ink">
                  {item.title}
                </h3>
                <p className="mt-2 text-sm leading-relaxed text-pretty text-ink-secondary">
                  {item.detail}
                </p>
              </li>
            ))}
          </ol>
        </section>

        <section
          id="cau-hoi"
          className="border-t border-black/8 bg-surface/60 py-16 lg:py-20"
        >
          <div className="mx-auto max-w-4xl px-4 sm:px-6">
            <h2 className="font-display text-2xl leading-[1.2] font-medium tracking-[-0.02em] text-balance text-ink sm:text-3xl">
              Câu hỏi thường gặp
            </h2>

            <dl className="mt-8 divide-y divide-black/8">
              {FAQS.map((item) => (
                <div key={item.question} className="py-5 first:pt-0 last:pb-0">
                  <dt className="text-base font-medium text-ink">
                    {item.question}
                  </dt>
                  <dd className="mt-2 max-w-[68ch] text-sm leading-relaxed text-pretty text-ink-secondary">
                    {item.answer}
                  </dd>
                </div>
              ))}
            </dl>
          </div>
        </section>

        <section className="mx-auto max-w-6xl px-4 py-16 sm:px-6">
          <div className="tb-card flex flex-col items-start justify-between gap-6 rounded-2xl p-6 sm:flex-row sm:items-center sm:p-8">
            <div className="space-y-1.5">
              <h2 className="font-display text-2xl leading-[1.2] font-medium tracking-[-0.02em] text-ink">
                Sẵn sàng cho chuyến đi sắp tới của bạn
              </h2>
              <p className="text-sm text-ink-secondary">
                Tạo chuyến đi đầu tiên trong chưa đầy một phút và gửi liên kết
                cho nhóm bạn.
              </p>
            </div>
            <Link
              to={user ? '/trips' : '/register'}
              className="inline-flex h-11 shrink-0 items-center justify-center gap-2 rounded-lg bg-accent px-5 text-sm font-medium text-white transition-colors hover:bg-accent-hover"
            >
              <span>{user ? 'Mở chuyến đi' : 'Tạo tài khoản miễn phí'}</span>
              <ArrowRight
                className="size-4 shrink-0"
                strokeWidth={1.75}
                aria-hidden="true"
              />
            </Link>
          </div>
        </section>
      </main>

      <footer className="border-t border-black/8 py-8">
        <div className="mx-auto flex max-w-6xl flex-col items-start justify-between gap-3 px-4 text-xs text-ink-muted sm:flex-row sm:items-center sm:px-6">
          <p>TravelBag · Ứng dụng lên kế hoạch du lịch theo nhóm</p>
          <div className="flex items-center gap-4">
            <Link to="/login" className="transition-colors hover:text-ink">
              Đăng nhập
            </Link>
            <Link to="/register" className="transition-colors hover:text-ink">
              Tạo tài khoản
            </Link>
          </div>
        </div>
      </footer>
    </div>
  );
};
