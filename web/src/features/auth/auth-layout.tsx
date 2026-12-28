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
  <div className="grid min-h-screen bg-[#F7F6F2] lg:grid-cols-[1.05fr_0.95fr]">
    <aside className="hidden flex-col justify-between border-r border-black/8 bg-[#EFEDE6] p-12 lg:flex">
      <div className="flex items-center gap-2.5">
        <span className="flex h-8 w-8 items-center justify-center rounded-lg bg-[#C2410C] text-white">
          <Compass className="h-4 w-4" strokeWidth={1.7} />
        </span>
        <span className="text-base font-semibold tracking-tight text-[#1A1917]">
          TravelBag
        </span>
      </div>

      <div className="max-w-lg space-y-8">
        <div className="space-y-3">
          <h1 className="text-3xl font-semibold leading-tight tracking-tight text-[#1A1917]">
            Lên lịch trình, xem bản đồ và chia tiền cho cả nhóm tại một nơi
          </h1>
          <p className="text-sm leading-relaxed text-[#57534E]">
            Mọi người cùng chỉnh sửa theo ngày, đồng bộ ngay thay đổi, chia sẻ
            ảnh đã tối ưu và tổng kết công nợ rõ ràng sau chuyến đi.
          </p>
        </div>

        <div className="rounded-2xl border border-black/8 bg-white p-5 shadow-xs">
          <div className="flex items-center justify-between border-b border-black/6 pb-3.5">
            <div>
              <p className="text-sm font-medium text-[#1A1917]">
                Đà Lạt 3 ngày cuối tuần
              </p>
              <p className="mt-0.5 font-mono text-xs text-[#78716C] tabular-nums">
                18/12 – 20/12 · Ngày 1
              </p>
            </div>
            <div className="flex items-center gap-3 text-xs text-[#57534E]">
              <span className="inline-flex items-center gap-1">
                <Users
                  className="h-3.5 w-3.5 text-[#78716C]"
                  strokeWidth={1.6}
                />
                <span className="tabular-nums">4</span>
              </span>
              <span className="inline-flex items-center gap-1">
                <Receipt
                  className="h-3.5 w-3.5 text-[#78716C]"
                  strokeWidth={1.6}
                />
                <span className="font-mono tabular-nums">2.450.000 đ</span>
              </span>
            </div>
          </div>

          <ol className="mt-4 space-y-3">
            {SAMPLE_STOPS.map((stop, index) => (
              <li key={stop.order} className="relative flex items-start gap-3">
                {index < SAMPLE_STOPS.length - 1 ? (
                  <span
                    aria-hidden="true"
                    className="absolute top-6 left-[11px] h-6 w-px border-l border-dashed border-[#C2410C]/40"
                  />
                ) : null}
                <span className="flex h-6 w-6 shrink-0 items-center justify-center rounded-full bg-[#FFF7ED] font-mono text-xs font-medium text-[#C2410C] ring-1 ring-[#C2410C]/20 tabular-nums">
                  {stop.order}
                </span>
                <div className="flex min-w-0 flex-1 items-baseline justify-between gap-3">
                  <div className="min-w-0">
                    <p className="truncate text-sm font-medium text-[#1A1917]">
                      {stop.name}
                    </p>
                    <p className="flex items-center gap-1 text-xs text-[#78716C]">
                      <MapPin className="h-3 w-3 shrink-0" strokeWidth={1.6} />
                      <span className="truncate">{stop.area}</span>
                    </p>
                  </div>
                  <span className="shrink-0 font-mono text-xs text-[#78716C] tabular-nums">
                    {stop.time}
                  </span>
                </div>
              </li>
            ))}
          </ol>
        </div>
      </div>

      <p className="text-xs text-[#78716C]">
        TravelBag · Công cụ cộng tác lịch trình du lịch nhóm
      </p>
    </aside>

    <main className="flex flex-col items-center justify-center p-6 sm:p-10">
      <div className="w-full max-w-md space-y-6">
        <div className="flex items-center gap-2.5 lg:hidden">
          <span className="flex h-8 w-8 items-center justify-center rounded-lg bg-[#C2410C] text-white">
            <Compass className="h-4 w-4" strokeWidth={1.7} />
          </span>
          <span className="text-base font-semibold tracking-tight text-[#1A1917]">
            TravelBag
          </span>
        </div>

        <div className="rounded-2xl border border-black/8 bg-white p-6 shadow-xs sm:p-8">
          <div className="space-y-1.5">
            <h2 className="text-xl font-semibold tracking-tight text-[#1A1917]">
              {title}
            </h2>
            <p className="text-sm text-[#57534E]">{subtitle}</p>
          </div>
          <div className="mt-6">{children}</div>
        </div>
      </div>
    </main>
  </div>
);
