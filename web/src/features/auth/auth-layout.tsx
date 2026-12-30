import { Compass, MapPin, Receipt, Users } from 'lucide-react';
import type { ReactNode } from 'react';

const SAMPLE_STOPS = [
  {
    order: 1,
    time: '08:30',
    name: 'Quán bánh căn Nhà Chung',
    area: 'Phường 3, Đà Lạt',
  },
  {
    order: 2,
    time: '10:30',
    name: 'Hồ Xuân Hương',
    area: 'Trung tâm thành phố',
  },
  { order: 3, time: '15:00', name: 'Đồi chè Cầu Đất', area: 'Xuân Trường' },
];

export const AuthLayout = ({
  title,
  subtitle,
  children,
}: {
  title: string;
  subtitle: string;
  children: ReactNode;
}) => (
  <div className="grid min-h-dvh bg-paper lg:grid-cols-[minmax(0,1.05fr)_minmax(0,0.95fr)]">
    <aside className="hidden flex-col justify-between border-e border-black/8 bg-subtle p-12 lg:flex">
      <div className="flex items-center gap-2.5">
        <span className="flex size-8 shrink-0 items-center justify-center rounded-lg bg-accent text-white">
          <Compass
            className="size-4 shrink-0"
            strokeWidth={2}
            absoluteStrokeWidth
            aria-hidden="true"
          />
        </span>
        <span className="text-base font-semibold text-ink">TravelBag</span>
      </div>

      <div className="max-w-lg space-y-8">
        <div className="space-y-3">
          <h1 className="font-display text-[2rem] leading-[1.15] font-medium tracking-[-0.02em] text-balance text-ink">
            Lên lịch trình, xem bản đồ và chia tiền cho cả nhóm tại một nơi
          </h1>
          <p className="max-w-[54ch] text-sm leading-relaxed text-pretty text-ink-secondary">
            Mọi người cùng chỉnh sửa theo ngày, đồng bộ ngay thay đổi, chia sẻ
            ảnh đã tối ưu và tổng kết công nợ rõ ràng sau chuyến đi.
          </p>
        </div>

        <div className="tb-card rounded-2xl p-5">
          <div className="flex items-center justify-between gap-3 border-b border-black/6 pb-3.5">
            <div className="min-w-0">
              <p className="truncate text-sm font-medium text-ink">
                Đà Lạt 3 ngày cuối tuần
              </p>
              <p className="mt-0.5 font-mono text-xs text-ink-muted tabular-nums">
                18/12 – 20/12 · Ngày 1
              </p>
            </div>
            <div className="flex shrink-0 items-center gap-3 text-xs text-ink-secondary">
              <span className="inline-flex items-center gap-1">
                <Users
                  className="size-3.5 shrink-0 text-ink-muted"
                  strokeWidth={1.6}
                  aria-hidden="true"
                />
                <span className="tabular-nums">4</span>
              </span>
              <span className="inline-flex items-center gap-1">
                <Receipt
                  className="size-3.5 shrink-0 text-ink-muted"
                  strokeWidth={1.6}
                  aria-hidden="true"
                />
                <span className="font-mono whitespace-nowrap tabular-nums">
                  2.450.000 đ
                </span>
              </span>
            </div>
          </div>

          <ol className="mt-4 space-y-3">
            {SAMPLE_STOPS.map((stop, index) => (
              <li key={stop.order} className="relative flex items-start gap-3">
                {index < SAMPLE_STOPS.length - 1 ? (
                  <span
                    aria-hidden="true"
                    className="absolute start-[11px] top-6 h-6 w-px border-s border-dashed border-accent/40"
                  />
                ) : null}
                <span className="flex size-6 shrink-0 items-center justify-center rounded-full bg-accent-soft font-mono text-xs font-medium text-accent ring-1 ring-accent/20 tabular-nums">
                  {stop.order}
                </span>
                <div className="flex min-w-0 flex-1 items-baseline justify-between gap-3">
                  <div className="min-w-0">
                    <p className="truncate text-sm font-medium text-ink">
                      {stop.name}
                    </p>
                    <p className="flex items-center gap-1 text-xs text-ink-muted">
                      <MapPin
                        className="size-3 shrink-0"
                        strokeWidth={1.6}
                        aria-hidden="true"
                      />
                      <span className="truncate">{stop.area}</span>
                    </p>
                  </div>
                  <span className="shrink-0 font-mono text-xs text-ink-muted tabular-nums">
                    {stop.time}
                  </span>
                </div>
              </li>
            ))}
          </ol>
        </div>
      </div>

      <p className="text-xs text-ink-muted">
        TravelBag · Công cụ cộng tác lịch trình du lịch nhóm
      </p>
    </aside>

    <main className="flex flex-col items-center justify-center p-6 sm:p-10">
      <div className="w-full max-w-md space-y-6">
        <div className="flex items-center gap-2.5 lg:hidden">
          <span className="flex size-8 shrink-0 items-center justify-center rounded-lg bg-accent text-white">
            <Compass
              className="size-4 shrink-0"
              strokeWidth={2}
              absoluteStrokeWidth
              aria-hidden="true"
            />
          </span>
          <span className="text-base font-semibold text-ink">TravelBag</span>
        </div>

        <div className="tb-card rounded-2xl p-6 sm:p-8">
          <div className="space-y-1.5">
            <h2 className="font-display text-2xl leading-[1.2] font-medium tracking-[-0.015em] text-balance text-ink">
              {title}
            </h2>
            <p className="text-sm leading-normal text-pretty text-ink-secondary">
              {subtitle}
            </p>
          </div>
          <div className="mt-6">{children}</div>
        </div>
      </div>
    </main>
  </div>
);
