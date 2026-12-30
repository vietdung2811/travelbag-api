import {
  ArrowRight,
  Cloud,
  CloudDrizzle,
  CloudFog,
  CloudLightning,
  CloudRain,
  CloudSun,
  Droplets,
  Snowflake,
  Sun,
  Umbrella,
} from 'lucide-react';
import { Fragment } from 'react';
import { formatDateVi } from '../../lib/trip-utils';
import type {
  DayWeatherSummary,
  WeatherIconKey,
  ZoneWeatherReading,
} from '../../lib/weather-utils';

export const WeatherGlyph = ({
  icon,
  className = 'size-3.5 shrink-0',
}: {
  icon: WeatherIconKey;
  className?: string;
}) => {
  switch (icon) {
    case 'sun':
      return (
        <Sun
          className={`${className} text-sun`}
          strokeWidth={1.75}
          absoluteStrokeWidth
          aria-hidden="true"
        />
      );
    case 'cloud-sun':
      return (
        <CloudSun
          className={`${className} text-sun`}
          strokeWidth={1.75}
          absoluteStrokeWidth
          aria-hidden="true"
        />
      );
    case 'cloud-fog':
      return (
        <CloudFog
          className={`${className} text-ink-muted`}
          strokeWidth={1.75}
          absoluteStrokeWidth
          aria-hidden="true"
        />
      );
    case 'cloud-drizzle':
      return (
        <CloudDrizzle
          className={`${className} text-rain`}
          strokeWidth={1.75}
          absoluteStrokeWidth
          aria-hidden="true"
        />
      );
    case 'cloud-rain':
      return (
        <CloudRain
          className={`${className} text-rain`}
          strokeWidth={1.75}
          absoluteStrokeWidth
          aria-hidden="true"
        />
      );
    case 'cloud-lightning':
      return (
        <CloudLightning
          className={`${className} text-accent`}
          strokeWidth={1.75}
          absoluteStrokeWidth
          aria-hidden="true"
        />
      );
    case 'snowflake':
      return (
        <Snowflake
          className={`${className} text-rain`}
          strokeWidth={1.75}
          absoluteStrokeWidth
          aria-hidden="true"
        />
      );
    default:
      return (
        <Cloud
          className={`${className} text-ink-secondary`}
          strokeWidth={1.75}
          absoluteStrokeWidth
          aria-hidden="true"
        />
      );
  }
};

export const DayTabWeatherChip = ({
  summary,
}: {
  summary: DayWeatherSummary;
}) => (
  <span
    data-testid={`day-tab-weather-${summary.dayId}`}
    title={
      summary.isMultiZone
        ? `${summary.zones.length} khu vực · ${summary.minTempC}°–${summary.maxTempC}°C`
        : `${summary.primaryCondition.label} · ${summary.minTempC}°–${summary.maxTempC}°C`
    }
    className="inline-flex shrink-0 items-center gap-1 font-mono text-[10px] font-medium tabular-nums"
  >
    <WeatherGlyph
      icon={summary.primaryCondition.icon}
      className="size-3 shrink-0"
    />
    <span>
      {summary.isMultiZone
        ? `${summary.minTempC}°–${summary.maxTempC}°`
        : `${summary.maxTempC}°`}
    </span>
  </span>
);

const formatZoneRain = (zone: ZoneWeatherReading): string | null => {
  if (
    zone.precipitationProbability !== null &&
    zone.precipitationProbability > 0
  ) {
    return `${zone.precipitationProbability}%`;
  }
  if (zone.precipitationMm !== null && zone.precipitationMm >= 0.5) {
    return `${zone.precipitationMm} mm`;
  }
  return null;
};

const formatWeatherSourceLabel = (summary: DayWeatherSummary): string => {
  if (summary.source === 'forecast') {
    return 'Dự báo Open-Meteo';
  }
  const refDate = summary.zones[0]?.referenceDate ?? summary.date;
  if (refDate === summary.date) {
    return `Thời tiết ghi nhận ngày ${formatDateVi(refDate)}`;
  }
  return `Tham khảo cùng kỳ ${formatDateVi(refDate)} (quá hạn dự báo 16 ngày)`;
};

export const DayWeatherStrip = ({
  summary,
}: {
  summary: DayWeatherSummary;
}) => {
  const rainyZoneLabels = summary.zones
    .filter((zone) => zone.rainAdvisory)
    .map((zone) => zone.label)
    .filter((label): label is string => Boolean(label));

  return (
    <div
      data-testid="day-weather-strip"
      className="space-y-2 rounded-xl bg-subtle/75 px-3.5 py-2.5 text-xs"
    >
      <div className="flex flex-wrap items-center justify-between gap-2">
        <div className="flex flex-wrap items-center gap-1.5">
          {summary.zones.map((zone, index) => {
            const rainText = formatZoneRain(zone);
            return (
              <Fragment key={`${zone.zoneId}-${index}`}>
                {index > 0 ? (
                  <ArrowRight
                    className="size-3 shrink-0 text-ink-muted"
                    strokeWidth={1.5}
                    aria-hidden="true"
                  />
                ) : null}
                <span className="inline-flex items-center gap-1.5 rounded-lg bg-surface px-2.5 py-1 text-ink shadow-2xs">
                  <WeatherGlyph
                    icon={zone.condition.icon}
                    className="size-3.5 shrink-0"
                  />
                  {summary.isMultiZone && zone.label ? (
                    <span className="max-w-[120px] truncate font-medium">
                      {zone.label}:
                    </span>
                  ) : null}
                  <span className="font-mono font-medium tabular-nums">
                    {zone.tempMinC}°–{zone.tempMaxC}°C
                  </span>
                  <span className="text-ink-secondary">
                    {zone.condition.label}
                  </span>
                  {rainText ? (
                    <span className="inline-flex items-center gap-0.5 font-mono text-[11px] text-rain tabular-nums">
                      <Droplets
                        className="size-3 shrink-0"
                        strokeWidth={1.5}
                        aria-hidden="true"
                      />
                      {rainText}
                    </span>
                  ) : null}
                </span>
              </Fragment>
            );
          })}
        </div>

        <span className="shrink-0 text-[11px] text-ink-muted">
          {formatWeatherSourceLabel(summary)}
        </span>
      </div>

      {summary.hasRainAdvisory ? (
        <p
          data-testid="weather-rain-advisory"
          className="flex items-start gap-1.5 rounded-lg bg-rain-soft px-2.5 py-1.5 text-[11px] leading-snug text-rain"
        >
          <Umbrella
            className="mt-0.5 size-3.5 shrink-0"
            strokeWidth={1.75}
            aria-hidden="true"
          />
          <span>
            {summary.isMultiZone && rainyZoneLabels.length > 0
              ? `Khả năng mưa cao tại ${rainyZoneLabels.join(', ')} — cân nhắc điểm trong nhà hoặc mang áo mưa`
              : 'Khả năng mưa cao trong ngày — cân nhắc điểm trong nhà hoặc mang áo mưa'}
          </span>
        </p>
      ) : null}
    </div>
  );
};

export const StopWeatherChip = ({
  reading,
}: {
  reading: ZoneWeatherReading;
}) => (
  <span
    data-testid="stop-weather-chip"
    className="inline-flex shrink-0 items-center gap-1 rounded-md border border-black/6 bg-paper px-1.5 py-0.5 font-mono text-[10px] font-medium whitespace-nowrap text-ink-secondary tabular-nums"
  >
    <WeatherGlyph icon={reading.condition.icon} className="size-3 shrink-0" />
    <span>
      {reading.tempMinC}°–{reading.tempMaxC}°
    </span>
    {reading.label ? (
      <span className="max-w-[90px] truncate font-sans text-ink-muted">
        · {reading.label}
      </span>
    ) : null}
  </span>
);
