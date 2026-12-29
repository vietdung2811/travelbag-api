import {
  AlertTriangle,
  Bike,
  Car,
  Footprints,
  Navigation,
  Plane,
} from 'lucide-react';
import {
  buildGoogleMapsDirectionsUrl,
  formatDistanceKmVi,
  formatDurationMinVi,
  type LocatedPlace,
  type RouteLegMetric,
  type TransportMode,
} from '../../lib/itinerary-route';

const TransportIcon = ({ mode }: { mode: TransportMode }) => {
  if (mode === 'car') {
    return (
      <Car
        className="size-3.5 shrink-0 text-ink-muted"
        strokeWidth={1.75}
        aria-hidden="true"
      />
    );
  }
  if (mode === 'walking') {
    return (
      <Footprints
        className="size-3.5 shrink-0 text-ink-muted"
        strokeWidth={1.75}
        aria-hidden="true"
      />
    );
  }
  return (
    <Bike
      className="size-3.5 shrink-0 text-ink-muted"
      strokeWidth={1.75}
      aria-hidden="true"
    />
  );
};

export const RouteLegConnector = ({
  from,
  to,
  leg,
  mode,
}: {
  from: LocatedPlace;
  to: LocatedPlace;
  leg: RouteLegMetric;
  mode: TransportMode;
}) => {
  const directionsUrl = buildGoogleMapsDirectionsUrl(from, to, mode);
  const prefix = leg.source === 'estimate' ? '~' : '';

  return (
    <div
      data-testid={`route-leg-${from.id}`}
      className="ms-5 border-s-2 border-dashed border-black/12 ps-4 py-1"
    >
      <div className="flex flex-wrap items-center justify-between gap-2 text-xs text-ink-secondary">
        <div className="flex min-w-0 flex-wrap items-center gap-1.5">
          <TransportIcon mode={mode} />
          <span className="font-mono text-[11px] font-medium tabular-nums">
            {prefix}
            {formatDistanceKmVi(leg.distanceKm)} · {prefix}
            {formatDurationMinVi(leg.durationMin)}
          </span>
          {leg.distanceKm >= 400 ? (
            <span className="inline-flex items-center gap-1 rounded-full bg-subtle px-2 py-0.5 text-[10px] font-medium text-ink-secondary">
              <Plane
                className="size-2.5 shrink-0"
                strokeWidth={1.85}
                aria-hidden="true"
              />
              <span>Chặng xa · Cân nhắc máy bay</span>
            </span>
          ) : null}
        </div>

        <a
          href={directionsUrl}
          target="_blank"
          rel="noopener noreferrer"
          aria-label={`Chỉ đường từ ${from.name ?? 'điểm trước'} đến ${to.name ?? 'điểm tiếp theo'}`}
          className="inline-flex shrink-0 items-center gap-1 rounded-md px-1.5 py-0.5 text-[11px] font-medium text-accent transition-colors hover:bg-accent-soft hover:text-accent-hover"
        >
          <Navigation
            className="size-3 shrink-0"
            strokeWidth={1.8}
            aria-hidden="true"
          />
          <span>Chỉ đường</span>
        </a>
      </div>

      {leg.transitWarning ? (
        <p
          data-testid="transit-warning"
          className="mt-1 flex items-start gap-1.5 rounded-lg border border-accent/25 bg-accent-soft/80 px-2.5 py-1.5 text-[11px] leading-snug text-accent-hover"
        >
          <AlertTriangle
            className="mt-0.5 size-3.5 shrink-0"
            strokeWidth={1.8}
            aria-hidden="true"
          />
          <span>{leg.transitWarning}</span>
        </p>
      ) : null}
    </div>
  );
};
