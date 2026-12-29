import type { TripPlace } from '../types/api';

export type TransportMode = 'motorbike' | 'car' | 'walking';

export type LocatedPlace = TripPlace & {
  latitude: number;
  longitude: number;
};

export type RouteLegMetric = {
  fromPlaceId: string;
  toPlaceId: string;
  distanceKm: number;
  durationMin: number;
  source: 'osrm' | 'estimate';
  transitWarning: string | null;
  availableGapMin: number | null;
};

export type OsrmLegRaw = {
  distanceMeters: number;
  durationSeconds: number;
};

export type DayRouteSummary = {
  totalDistanceKm: number;
  totalDurationMin: number;
  source: 'osrm' | 'estimate';
  locatedCount: number;
  legsByFromId: Record<string, RouteLegMetric>;
};

export type OptimizeRouteOptions = {
  mode: TransportMode;
  startPlaceId?: string | null;
  endPlaceId?: string | null;
  preserveTimedOrder?: boolean;
};

export type OptimizeRouteResult = {
  orderedPlaces: TripPlace[];
  currentDistanceKm: number;
  optimizedDistanceKm: number;
  savedDistanceKm: number;
  savedPercent: number;
  currentDurationMin: number;
  optimizedDurationMin: number;
  savedDurationMin: number;
  alreadyOptimal: boolean;
  timedOrderChanged: boolean;
  algorithm: 'exact-dp' | 'two-opt' | 'timed-anchored';
};

export const TRANSPORT_MODE_META: Record<
  TransportMode,
  {
    label: string;
    speedKmh: number;
    detourFactor: number;
    osrmProfile: 'driving' | 'foot';
    googleTravelMode: 'driving' | 'walking';
  }
> = {
  motorbike: {
    label: 'Xe máy',
    speedKmh: 28,
    detourFactor: 1.25,
    osrmProfile: 'driving',
    googleTravelMode: 'driving',
  },
  car: {
    label: 'Ô tô',
    speedKmh: 34,
    detourFactor: 1.25,
    osrmProfile: 'driving',
    googleTravelMode: 'driving',
  },
  walking: {
    label: 'Đi bộ',
    speedKmh: 4.8,
    detourFactor: 1.18,
    osrmProfile: 'foot',
    googleTravelMode: 'walking',
  },
};

const EARTH_RADIUS_KM = 6371;
const MAX_EXACT_DP_STOPS = 12;

export const hasCoordinates = (place: TripPlace): place is LocatedPlace =>
  typeof place.latitude === 'number' &&
  typeof place.longitude === 'number' &&
  Number.isFinite(place.latitude) &&
  Number.isFinite(place.longitude);

const toRadians = (degrees: number): number => (degrees * Math.PI) / 180;

export const haversineKm = (
  a: { latitude: number; longitude: number },
  b: { latitude: number; longitude: number },
): number => {
  const dLat = toRadians(b.latitude - a.latitude);
  const dLng = toRadians(b.longitude - a.longitude);
  const lat1 = toRadians(a.latitude);
  const lat2 = toRadians(b.latitude);

  const sinLat = Math.sin(dLat / 2);
  const sinLng = Math.sin(dLng / 2);
  const h = sinLat * sinLat + Math.cos(lat1) * Math.cos(lat2) * sinLng * sinLng;
  return 2 * EARTH_RADIUS_KM * Math.asin(Math.min(1, Math.sqrt(h)));
};

export const estimateRoadDistanceKm = (
  a: { latitude: number; longitude: number },
  b: { latitude: number; longitude: number },
  mode: TransportMode,
): number => haversineKm(a, b) * TRANSPORT_MODE_META[mode].detourFactor;

export const estimateDurationMinutes = (
  distanceKm: number,
  mode: TransportMode,
): number => {
  if (distanceKm < 0.03) {
    return 0;
  }
  const minutes = (distanceKm / TRANSPORT_MODE_META[mode].speedKmh) * 60;
  return Math.max(1, Math.round(minutes));
};

const parseClockMinutes = (value?: string | null): number | null => {
  if (!value) {
    return null;
  }
  const match = /^(\d{2}):(\d{2})$/.exec(value.trim());
  if (!match) {
    return null;
  }
  const hours = Number(match[1]);
  const minutes = Number(match[2]);
  if (hours > 23 || minutes > 59) {
    return null;
  }
  return hours * 60 + minutes;
};

export const computeTransitWarning = (
  from: TripPlace,
  to: TripPlace,
  durationMin: number,
): { transitWarning: string | null; availableGapMin: number | null } => {
  const fromEnd = parseClockMinutes(from.endTime);
  const toStart = parseClockMinutes(to.startTime);
  if (fromEnd === null || toStart === null) {
    return { transitWarning: null, availableGapMin: null };
  }
  const gap = toStart - fromEnd;
  if (gap < 0) {
    // Already flagged by time-overlap warning in getPlaceTimeWarnings
    return { transitWarning: null, availableGapMin: gap };
  }
  if (durationMin > gap + 2) {
    return {
      availableGapMin: gap,
      transitWarning: `Cần khoảng ${formatDurationMinVi(durationMin)} di chuyển nhưng chỉ trống ${formatDurationMinVi(gap)} giữa 2 điểm.`,
    };
  }
  return { transitWarning: null, availableGapMin: gap };
};

export const computeDayRouteSummary = (
  places: TripPlace[],
  mode: TransportMode,
  osrmLegs?: OsrmLegRaw[] | null,
): DayRouteSummary => {
  const located = places.filter(hasCoordinates);
  const useOsrm =
    Array.isArray(osrmLegs) &&
    located.length >= 2 &&
    osrmLegs.length === located.length - 1;

  const legByPairKey = new Map<
    string,
    { distanceKm: number; durationMin: number; source: 'osrm' | 'estimate' }
  >();

  let totalDistanceKm = 0;
  let totalDurationMin = 0;

  for (let i = 0; i < located.length - 1; i += 1) {
    const from = located[i];
    const to = located[i + 1];

    let distanceKm: number;
    let durationMin: number;
    let source: 'osrm' | 'estimate';

    if (useOsrm && osrmLegs) {
      const raw = osrmLegs[i];
      distanceKm = raw.distanceMeters / 1000;
      durationMin =
        mode === 'motorbike'
          ? estimateDurationMinutes(distanceKm, 'motorbike')
          : distanceKm < 0.03
            ? 0
            : Math.max(1, Math.round(raw.durationSeconds / 60));
      source = 'osrm';
    } else {
      distanceKm = estimateRoadDistanceKm(from, to, mode);
      durationMin = estimateDurationMinutes(distanceKm, mode);
      source = 'estimate';
    }

    totalDistanceKm += distanceKm;
    totalDurationMin += durationMin;
    legByPairKey.set(`${from.id}->${to.id}`, {
      distanceKm,
      durationMin,
      source,
    });
  }

  const legsByFromId: Record<string, RouteLegMetric> = {};
  for (let i = 0; i < places.length - 1; i += 1) {
    const from = places[i];
    const to = places[i + 1];
    if (!hasCoordinates(from) || !hasCoordinates(to)) {
      continue;
    }
    const pair = legByPairKey.get(`${from.id}->${to.id}`);
    const distanceKm =
      pair?.distanceKm ?? estimateRoadDistanceKm(from, to, mode);
    const durationMin =
      pair?.durationMin ?? estimateDurationMinutes(distanceKm, mode);
    const source = pair?.source ?? 'estimate';
    const { transitWarning, availableGapMin } = computeTransitWarning(
      from,
      to,
      durationMin,
    );

    legsByFromId[from.id] = {
      fromPlaceId: from.id,
      toPlaceId: to.id,
      distanceKm,
      durationMin,
      source,
      transitWarning,
      availableGapMin,
    };
  }

  return {
    totalDistanceKm,
    totalDurationMin,
    source: useOsrm ? 'osrm' : 'estimate',
    locatedCount: located.length,
    legsByFromId,
  };
};

const pathDistanceKm = (stops: LocatedPlace[], mode: TransportMode): number => {
  let total = 0;
  for (let i = 0; i < stops.length - 1; i += 1) {
    total += estimateRoadDistanceKm(stops[i], stops[i + 1], mode);
  }
  return total;
};

const pathDurationMin = (
  stops: LocatedPlace[],
  mode: TransportMode,
): number => {
  let total = 0;
  for (let i = 0; i < stops.length - 1; i += 1) {
    const km = estimateRoadDistanceKm(stops[i], stops[i + 1], mode);
    total += estimateDurationMinutes(km, mode);
  }
  return total;
};

const buildDistanceMatrix = (
  stops: LocatedPlace[],
  mode: TransportMode,
): number[][] => {
  const n = stops.length;
  const matrix: number[][] = Array.from({ length: n }, () =>
    new Array<number>(n).fill(0),
  );
  for (let i = 0; i < n; i += 1) {
    for (let j = i + 1; j < n; j += 1) {
      const d = estimateRoadDistanceKm(stops[i], stops[j], mode);
      matrix[i][j] = d;
      matrix[j][i] = d;
    }
  }
  return matrix;
};

/**
 * Exact shortest Hamiltonian path via Held-Karp DP.
 * Supports fixed start index (always 0) and optional fixed end index.
 */
const solveExactPath = (
  stops: LocatedPlace[],
  mode: TransportMode,
  fixedEndIndex: number | null,
): LocatedPlace[] => {
  const n = stops.length;
  if (n <= 2) {
    return stops;
  }
  const dist = buildDistanceMatrix(stops, mode);
  const fullMask = (1 << n) - 1;
  const dp: Float64Array[] = Array.from({ length: 1 << n }, () => {
    const arr = new Float64Array(n);
    arr.fill(Number.POSITIVE_INFINITY);
    return arr;
  });
  const parent: Int16Array[] = Array.from({ length: 1 << n }, () => {
    const arr = new Int16Array(n);
    arr.fill(-1);
    return arr;
  });

  dp[1][0] = 0;

  for (let mask = 1; mask <= fullMask; mask += 1) {
    if ((mask & 1) === 0) {
      continue;
    }
    const row = dp[mask];
    for (let last = 0; last < n; last += 1) {
      const cost = row[last];
      if (!Number.isFinite(cost)) {
        continue;
      }
      if (
        fixedEndIndex !== null &&
        last === fixedEndIndex &&
        mask !== fullMask
      ) {
        continue;
      }
      for (let next = 1; next < n; next += 1) {
        if ((mask & (1 << next)) !== 0) {
          continue;
        }
        const nextMask = mask | (1 << next);
        if (
          fixedEndIndex !== null &&
          next === fixedEndIndex &&
          nextMask !== fullMask
        ) {
          continue;
        }
        const nextCost = cost + dist[last][next];
        if (nextCost < dp[nextMask][next]) {
          dp[nextMask][next] = nextCost;
          parent[nextMask][next] = last;
        }
      }
    }
  }

  let bestEnd = fixedEndIndex ?? 1;
  if (fixedEndIndex === null) {
    let bestCost = Number.POSITIVE_INFINITY;
    for (let i = 1; i < n; i += 1) {
      if (dp[fullMask][i] < bestCost) {
        bestCost = dp[fullMask][i];
        bestEnd = i;
      }
    }
  }

  const orderIndices: number[] = [];
  let curMask = fullMask;
  let curNode = bestEnd;
  while (curNode !== -1) {
    orderIndices.push(curNode);
    const prev = parent[curMask][curNode];
    curMask ^= 1 << curNode;
    curNode = prev;
  }
  orderIndices.reverse();
  return orderIndices.map((idx) => stops[idx]);
};

/**
 * Nearest-neighbor + 2-Opt local search for > 12 located stops.
 * Preserves index 0 as start and optional fixedEndIndex as end.
 */
const solveTwoOptPath = (
  stops: LocatedPlace[],
  mode: TransportMode,
  fixedEndIndex: number | null,
): LocatedPlace[] => {
  const n = stops.length;
  if (n <= 2) {
    return stops;
  }
  const dist = buildDistanceMatrix(stops, mode);
  const visited = new Uint8Array(n);
  const order: number[] = [0];
  visited[0] = 1;
  if (fixedEndIndex !== null) {
    visited[fixedEndIndex] = 1;
  }

  const targetCount = fixedEndIndex !== null ? n - 1 : n;
  while (order.length < targetCount) {
    const last = order[order.length - 1];
    let nearest = -1;
    let bestDist = Number.POSITIVE_INFINITY;
    for (let candidate = 1; candidate < n; candidate += 1) {
      if (!visited[candidate] && dist[last][candidate] < bestDist) {
        bestDist = dist[last][candidate];
        nearest = candidate;
      }
    }
    if (nearest === -1) {
      break;
    }
    visited[nearest] = 1;
    order.push(nearest);
  }
  if (fixedEndIndex !== null) {
    order.push(fixedEndIndex);
  }

  const maxSwapIndex =
    fixedEndIndex !== null ? order.length - 2 : order.length - 1;
  let improved = true;
  let guard = 0;
  while (improved && guard < 200) {
    improved = false;
    guard += 1;
    for (let i = 1; i < maxSwapIndex; i += 1) {
      for (let k = i + 1; k <= maxSwapIndex; k += 1) {
        const a = order[i - 1];
        const b = order[i];
        const c = order[k];
        const hasNext = k + 1 < order.length;
        const d = hasNext ? order[k + 1] : -1;

        const before = dist[a][b] + (hasNext ? dist[c][d] : 0);
        const after = dist[a][c] + (hasNext ? dist[b][d] : 0);
        if (after + 1e-6 < before) {
          let left = i;
          let right = k;
          while (left < right) {
            const tmp = order[left];
            order[left] = order[right];
            order[right] = tmp;
            left += 1;
            right -= 1;
          }
          improved = true;
        }
      }
    }
  }

  return order.map((idx) => stops[idx]);
};

const optimizeLocatedList = (
  located: LocatedPlace[],
  mode: TransportMode,
  startId: string | null,
  endId: string | null,
): { ordered: LocatedPlace[]; algorithm: 'exact-dp' | 'two-opt' } => {
  if (located.length <= 2) {
    return { ordered: located, algorithm: 'exact-dp' };
  }

  const startIdx = startId
    ? located.findIndex((item) => item.id === startId)
    : 0;
  const resolvedStartIdx = startIdx >= 0 ? startIdx : 0;

  const working: LocatedPlace[] = [
    located[resolvedStartIdx],
    ...located.filter((_, idx) => idx !== resolvedStartIdx),
  ];

  const resolvedEndIdx =
    endId && endId !== working[0].id
      ? working.findIndex((item) => item.id === endId)
      : -1;
  const fixedEnd = resolvedEndIdx > 0 ? resolvedEndIdx : null;

  if (working.length <= MAX_EXACT_DP_STOPS) {
    return {
      ordered: solveExactPath(working, mode, fixedEnd),
      algorithm: 'exact-dp',
    };
  }
  return {
    ordered: solveTwoOptPath(working, mode, fixedEnd),
    algorithm: 'two-opt',
  };
};

/**
 * Optimizes located stops while keeping timed stops (with startTime)
 * in their original relative order and inserting untimed stops into
 * the geographically cheapest slots between them.
 */
const optimizeWithTimedAnchors = (
  located: LocatedPlace[],
  mode: TransportMode,
  startId: string | null,
  endId: string | null,
): LocatedPlace[] => {
  const timed = located.filter((item) => Boolean(item.startTime));
  const untimed = located.filter((item) => !item.startTime);

  if (untimed.length === 0) {
    return located;
  }

  const anchors: LocatedPlace[] = [...timed];

  if (startId) {
    const startUntimedIdx = untimed.findIndex((item) => item.id === startId);
    if (startUntimedIdx >= 0) {
      const [pinnedStart] = untimed.splice(startUntimedIdx, 1);
      anchors.unshift(pinnedStart);
    }
  }

  if (endId && endId !== startId) {
    const endUntimedIdx = untimed.findIndex((item) => item.id === endId);
    if (endUntimedIdx >= 0) {
      const [pinnedEnd] = untimed.splice(endUntimedIdx, 1);
      anchors.push(pinnedEnd);
    }
  }

  const buckets: LocatedPlace[][] = Array.from(
    { length: anchors.length + 1 },
    () => [],
  );

  const allowBeforeFirst = !startId || anchors[0]?.id !== startId;
  const allowAfterLast = !endId || anchors[anchors.length - 1]?.id !== endId;

  for (const freeStop of untimed) {
    let bestBucket = allowBeforeFirst ? 0 : 1;
    let bestAddedCost = Number.POSITIVE_INFINITY;

    const minBucket = allowBeforeFirst ? 0 : 1;
    const maxBucket = allowAfterLast ? anchors.length : anchors.length - 1;

    for (let b = minBucket; b <= maxBucket; b += 1) {
      const left = b > 0 ? anchors[b - 1] : null;
      const right = b < anchors.length ? anchors[b] : null;
      let added: number;
      if (left && right) {
        added =
          estimateRoadDistanceKm(left, freeStop, mode) +
          estimateRoadDistanceKm(freeStop, right, mode) -
          estimateRoadDistanceKm(left, right, mode);
      } else if (left) {
        added = estimateRoadDistanceKm(left, freeStop, mode);
      } else if (right) {
        added = estimateRoadDistanceKm(freeStop, right, mode);
      } else {
        added = 0;
      }
      if (added < bestAddedCost) {
        bestAddedCost = added;
        bestBucket = b;
      }
    }
    buckets[bestBucket].push(freeStop);
  }

  const result: LocatedPlace[] = [];
  for (let b = 0; b < buckets.length; b += 1) {
    const segment = buckets[b];
    if (segment.length > 1) {
      const leftAnchor = b > 0 ? anchors[b - 1] : null;
      const rightAnchor = b < anchors.length ? anchors[b] : null;
      if (leftAnchor && rightAnchor) {
        const sub = optimizeLocatedList(
          [leftAnchor, ...segment, rightAnchor],
          mode,
          leftAnchor.id,
          rightAnchor.id,
        ).ordered;
        result.push(...sub.slice(1, -1));
      } else if (leftAnchor) {
        const sub = optimizeLocatedList(
          [leftAnchor, ...segment],
          mode,
          leftAnchor.id,
          null,
        ).ordered;
        result.push(...sub.slice(1));
      } else if (rightAnchor) {
        const sub = optimizeLocatedList(
          [...segment, rightAnchor],
          mode,
          null,
          rightAnchor.id,
        ).ordered;
        result.push(...sub.slice(0, -1));
      } else {
        result.push(...optimizeLocatedList(segment, mode, null, null).ordered);
      }
    } else if (segment.length === 1) {
      result.push(segment[0]);
    }
    if (b < anchors.length) {
      result.push(anchors[b]);
    }
  }

  return result;
};

const reattachUnlocatedPlaces = (
  originalPlaces: TripPlace[],
  orderedLocated: LocatedPlace[],
): TripPlace[] => {
  const unlocatedBeforeFirst: TripPlace[] = [];
  const unlocatedAfterAnchor = new Map<string, TripPlace[]>();
  let lastLocatedId: string | null = null;

  for (const place of originalPlaces) {
    if (hasCoordinates(place)) {
      lastLocatedId = place.id;
    } else if (lastLocatedId === null) {
      unlocatedBeforeFirst.push(place);
    } else {
      const list = unlocatedAfterAnchor.get(lastLocatedId) ?? [];
      list.push(place);
      unlocatedAfterAnchor.set(lastLocatedId, list);
    }
  }

  const merged: TripPlace[] = [...unlocatedBeforeFirst];
  for (const stop of orderedLocated) {
    merged.push(stop);
    const trailing = unlocatedAfterAnchor.get(stop.id);
    if (trailing) {
      merged.push(...trailing);
    }
  }
  return merged;
};

export const optimizeDayRoute = (
  places: TripPlace[],
  options: OptimizeRouteOptions,
): OptimizeRouteResult => {
  const {
    mode,
    startPlaceId = null,
    endPlaceId = null,
    preserveTimedOrder = false,
  } = options;

  const located = places.filter(hasCoordinates);
  const currentDistanceKm = pathDistanceKm(located, mode);
  const currentDurationMin = pathDurationMin(located, mode);

  if (located.length < 3) {
    return {
      orderedPlaces: places,
      currentDistanceKm,
      optimizedDistanceKm: currentDistanceKm,
      savedDistanceKm: 0,
      savedPercent: 0,
      currentDurationMin,
      optimizedDurationMin: currentDurationMin,
      savedDurationMin: 0,
      alreadyOptimal: true,
      timedOrderChanged: false,
      algorithm: 'exact-dp',
    };
  }

  const hasTimedStops = located.some((item) => Boolean(item.startTime));
  let orderedLocated: LocatedPlace[];
  let algorithm: 'exact-dp' | 'two-opt' | 'timed-anchored';

  if (preserveTimedOrder && hasTimedStops) {
    orderedLocated = optimizeWithTimedAnchors(
      located,
      mode,
      startPlaceId,
      endPlaceId,
    );
    algorithm = 'timed-anchored';
  } else {
    const solved = optimizeLocatedList(located, mode, startPlaceId, endPlaceId);
    orderedLocated = solved.ordered;
    algorithm = solved.algorithm;
  }

  const optimizedDistanceKm = pathDistanceKm(orderedLocated, mode);
  const optimizedDurationMin = pathDurationMin(orderedLocated, mode);

  const orderedPlaces = reattachUnlocatedPlaces(places, orderedLocated);
  const idsChanged = orderedPlaces.some(
    (place, idx) => place.id !== places[idx]?.id,
  );
  const savedDistanceKm = Math.max(0, currentDistanceKm - optimizedDistanceKm);
  const savedDurationMin = Math.max(
    0,
    currentDurationMin - optimizedDurationMin,
  );
  const savedPercent =
    currentDistanceKm > 0.05
      ? Math.round((savedDistanceKm / currentDistanceKm) * 100)
      : 0;

  const alreadyOptimal = !idsChanged || savedDistanceKm < 0.05;

  const originalTimedIds = places
    .filter((item) => Boolean(item.startTime))
    .map((item) => item.id);
  const nextTimedIds = orderedPlaces
    .filter((item) => Boolean(item.startTime))
    .map((item) => item.id);
  const timedOrderChanged = originalTimedIds.some(
    (id, idx) => id !== nextTimedIds[idx],
  );

  return {
    orderedPlaces: alreadyOptimal ? places : orderedPlaces,
    currentDistanceKm,
    optimizedDistanceKm: alreadyOptimal
      ? currentDistanceKm
      : optimizedDistanceKm,
    savedDistanceKm: alreadyOptimal ? 0 : savedDistanceKm,
    savedPercent: alreadyOptimal ? 0 : savedPercent,
    currentDurationMin,
    optimizedDurationMin: alreadyOptimal
      ? currentDurationMin
      : optimizedDurationMin,
    savedDurationMin: alreadyOptimal ? 0 : savedDurationMin,
    alreadyOptimal,
    timedOrderChanged: alreadyOptimal ? false : timedOrderChanged,
    algorithm,
  };
};

export const buildGoogleMapsDirectionsUrl = (
  from: { latitude: number; longitude: number },
  to: { latitude: number; longitude: number },
  mode: TransportMode,
): string => {
  const travelmode = TRANSPORT_MODE_META[mode].googleTravelMode;
  return `https://www.google.com/maps/dir/?api=1&origin=${from.latitude},${from.longitude}&destination=${to.latitude},${to.longitude}&travelmode=${travelmode}`;
};

export const formatDistanceKmVi = (km: number): string => {
  if (km < 1) {
    return `${Math.round(km * 1000)} m`;
  }
  return `${km.toFixed(1).replace('.', ',')} km`;
};

export const formatDurationMinVi = (minutes: number): string => {
  if (minutes <= 0) {
    return '< 1 phút';
  }
  if (minutes < 60) {
    return `${minutes} phút`;
  }
  const hours = Math.floor(minutes / 60);
  const rem = minutes % 60;
  return rem === 0 ? `${hours} giờ` : `${hours}g ${rem}p`;
};
