import L from 'leaflet';
import 'leaflet/dist/leaflet.css';
import { MapPin } from 'lucide-react';
import { useEffect, useMemo, useRef } from 'react';
import type { TripPlace } from '../../types/api';

export type MapStop = {
  place: TripPlace;
  orderLabel: string;
  dayNumber: number;
};

const VIETNAM_CENTER: [number, number] = [16.0544, 108.2022];

const escapeHtml = (value: string): string =>
  value
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;');

const createPinIcon = (label: string, active: boolean): L.DivIcon =>
  L.divIcon({
    className: '',
    html: `<div class="tb-map-pin ${active ? 'tb-map-pin--active' : ''}">${escapeHtml(label)}</div>`,
    iconSize: [28, 28],
    iconAnchor: [14, 14],
    popupAnchor: [0, -16],
  });

export const ItineraryMap = ({
  stops,
  selectedPlaceId,
  onSelectPlace,
  connectRoute,
  routeGeometry,
}: {
  stops: MapStop[];
  selectedPlaceId: string | null;
  onSelectPlace: (placeId: string) => void;
  connectRoute: boolean;
  routeGeometry?: Array<[number, number]> | null;
}) => {
  const containerRef = useRef<HTMLDivElement | null>(null);
  const mapRef = useRef<L.Map | null>(null);
  const layerGroupRef = useRef<L.LayerGroup | null>(null);
  const markersRef = useRef<Map<string, L.Marker>>(new Map());
  const onSelectRef = useRef(onSelectPlace);
  const boundsKeyRef = useRef<string>('');

  useEffect(() => {
    onSelectRef.current = onSelectPlace;
  }, [onSelectPlace]);

  const locatedStops = useMemo(
    () =>
      stops.filter(
        (
          item,
        ): item is MapStop & {
          place: TripPlace & { latitude: number; longitude: number };
        } =>
          typeof item.place.latitude === 'number' &&
          typeof item.place.longitude === 'number',
      ),
    [stops],
  );

  useEffect(() => {
    const element = containerRef.current;
    if (!element || mapRef.current) {
      return;
    }

    const map = L.map(element, {
      center: VIETNAM_CENTER,
      zoom: 6,
      scrollWheelZoom: true,
    });

    L.tileLayer('https://{s}.tile.openstreetmap.org/{z}/{x}/{y}.png', {
      attribution: '&copy; OpenStreetMap contributors',
      maxZoom: 19,
    }).addTo(map);

    const group = L.layerGroup().addTo(map);
    const markers = markersRef.current;
    mapRef.current = map;
    layerGroupRef.current = group;

    let observer: ResizeObserver | null = null;
    if (typeof ResizeObserver !== 'undefined') {
      observer = new ResizeObserver((entries) => {
        const rect = entries[0]?.contentRect;
        if (rect && rect.width > 0 && rect.height > 0) {
          map.invalidateSize();
        }
      });
      observer.observe(element);
    }

    return () => {
      observer?.disconnect();
      map.remove();
      mapRef.current = null;
      layerGroupRef.current = null;
      markers.clear();
    };
  }, []);

  useEffect(() => {
    const map = mapRef.current;
    const group = layerGroupRef.current;
    if (!map || !group) {
      return;
    }

    group.clearLayers();
    markersRef.current.clear();

    const coords: [number, number][] = [];

    for (const item of locatedStops) {
      const latLng: [number, number] = [
        item.place.latitude,
        item.place.longitude,
      ];
      coords.push(latLng);

      const active = item.place.id === selectedPlaceId;
      const marker = L.marker(latLng, {
        icon: createPinIcon(item.orderLabel, active),
        zIndexOffset: active ? 500 : 0,
      });

      const title = escapeHtml(item.place.name ?? 'Địa điểm');
      const address = item.place.address
        ? `<div style="margin-top:2px;font-size:11px;color:#78716C">${escapeHtml(item.place.address)}</div>`
        : '';
      const time = item.place.startTime
        ? `<div style="margin-top:4px;font-size:11px;font-family:monospace;color:#C2410C">${escapeHtml(item.place.startTime)}${item.place.endTime ? ` – ${escapeHtml(item.place.endTime)}` : ''}</div>`
        : '';
      marker.bindPopup(
        `<div style="min-width:150px"><div style="font-weight:600;font-size:13px;color:#1A1917">${title}</div>${address}${time}</div>`,
      );
      marker.on('click', () => {
        onSelectRef.current(item.place.id);
      });

      marker.addTo(group);
      markersRef.current.set(item.place.id, marker);
    }

    if (connectRoute && coords.length >= 2) {
      if (routeGeometry && routeGeometry.length >= 2) {
        L.polyline(routeGeometry, {
          color: '#FFFFFF',
          weight: 6,
          opacity: 0.75,
        }).addTo(group);
        L.polyline(routeGeometry, {
          color: '#C2410C',
          weight: 3.5,
          opacity: 0.88,
        }).addTo(group);
      } else {
        L.polyline(coords, {
          color: '#C2410C',
          weight: 2.5,
          opacity: 0.75,
          dashArray: '6 6',
        }).addTo(group);
      }
    }

    const nextBoundsKey = coords
      .map(([lat, lng]) => `${lat.toFixed(4)},${lng.toFixed(4)}`)
      .join('|');

    if (nextBoundsKey !== boundsKeyRef.current) {
      boundsKeyRef.current = nextBoundsKey;
      if (coords.length === 1) {
        map.setView(coords[0], 14, { animate: true });
      } else if (coords.length > 1) {
        map.fitBounds(L.latLngBounds(coords), {
          padding: [40, 40],
          maxZoom: 15,
        });
      }
    }
  }, [locatedStops, selectedPlaceId, connectRoute, routeGeometry]);

  useEffect(() => {
    const map = mapRef.current;
    if (!map || !selectedPlaceId) {
      return;
    }
    const marker = markersRef.current.get(selectedPlaceId);
    if (!marker) {
      return;
    }
    map.panTo(marker.getLatLng(), { animate: true });
    marker.openPopup();
  }, [selectedPlaceId]);

  return (
    <div className="tb-card relative h-full w-full overflow-hidden rounded-2xl bg-subtle">
      <div
        ref={containerRef}
        aria-label="Bản đồ lịch trình chuyến đi"
        className="h-full w-full"
      />
      {locatedStops.length === 0 ? (
        <div className="tb-popover pointer-events-none absolute inset-x-4 bottom-4 z-10 flex items-center gap-2 rounded-xl bg-surface/95 px-3.5 py-2.5 text-xs leading-normal text-pretty text-ink-secondary backdrop-blur-xs">
          <MapPin
            className="size-4 shrink-0 text-accent"
            strokeWidth={1.75}
            aria-hidden="true"
          />
          <span>
            Thêm địa điểm có toạ độ (qua Google Places hoặc nhập vĩ độ/kinh độ)
            để hiển thị tuyến đường trên bản đồ.
          </span>
        </div>
      ) : null}
    </div>
  );
};
