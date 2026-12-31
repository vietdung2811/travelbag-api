import {
  DndContext,
  KeyboardSensor,
  PointerSensor,
  closestCenter,
  useSensor,
  useSensors,
  type DragEndEvent,
} from '@dnd-kit/core';
import {
  SortableContext,
  arrayMove,
  sortableKeyboardCoordinates,
  verticalListSortingStrategy,
} from '@dnd-kit/sortable';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import {
  AlertCircle,
  ArrowLeft,
  ArrowUpDown,
  Bike,
  Calendar,
  Car,
  CheckCircle2,
  ChevronLeft,
  ChevronRight,
  Footprints,
  GitPullRequest,
  History,
  List,
  Lock,
  Map as MapIcon,
  Pencil,
  Play,
  RefreshCw,
  Route,
  ShieldCheck,
  Ticket,
  Unlock,
  Users,
  Waypoints,
} from 'lucide-react';
import { Fragment, lazy, Suspense, useEffect, useMemo, useState } from 'react';
import { Link, useNavigate, useParams } from 'react-router-dom';
import { AppShell } from '../../components/app-shell';
import { useToast } from '../../components/toast-store';
import { ApiClientError } from '../../lib/api-client';
import {
  TRANSPORT_MODE_META,
  computeDayRouteSummary,
  formatDistanceKmVi,
  formatDurationMinVi,
  hasCoordinates,
  type TransportMode,
} from '../../lib/itinerary-route';
import {
  getPlaceTimeWarnings,
  isDayChronological,
  sortPlacesByTime,
} from '../../lib/itinerary-time';
import { fetchWithOfflineFallback } from '../../lib/offline-cache';
import {
  formatDateRangeVi,
  formatDateVi,
  tripRoleLabel,
  tripStatusLabel,
} from '../../lib/trip-utils';
import { usePwaStatus } from '../../lib/use-pwa-status';
import {
  clusterDayWeatherZones,
  type ZoneWeatherReading,
} from '../../lib/weather-utils';
import type {
  AddTripPlaceInput,
  ChangeRequestAction,
  TripDay,
  TripDetail,
  UpdateTripInput,
  UpdateTripPlaceInput,
} from '../../types/api';
import { useAuth } from '../auth/auth-store';
import { fetchTripBookingsApi, maskConfirmationCode } from './bookings-api';
import { DayTabWeatherChip, DayWeatherStrip } from './day-weather-badge';
import { EditTripModal } from './edit-trip-modal';
import type { MapStop } from './itinerary-map';
import { PlaceSearchBox } from './place-search-box';
import { fetchDayRoadRoute } from './route-api';
import { RouteLegConnector } from './route-leg-connector';
import { RouteOptimizeModal } from './route-optimize-modal';
import { SortableStopCard } from './sortable-stop-card';
import { fetchTripWeatherApi } from './weather-api';

const BookingsTab = lazy(() =>
  import('./bookings-tab').then((m) => ({ default: m.BookingsTab })),
);
const ChecklistTab = lazy(() =>
  import('./checklist-tab').then((m) => ({ default: m.ChecklistTab })),
);
const DayHistoryPanel = lazy(() =>
  import('./day-history-panel').then((m) => ({ default: m.DayHistoryPanel })),
);
const DayProposalsPanel = lazy(() =>
  import('./day-proposals-panel').then((m) => ({
    default: m.DayProposalsPanel,
  })),
);
const ExpensesTab = lazy(() =>
  import('./expenses-tab').then((m) => ({ default: m.ExpensesTab })),
);
const ItineraryMap = lazy(() =>
  import('./itinerary-map').then((m) => ({ default: m.ItineraryMap })),
);
const MembersTab = lazy(() =>
  import('./members-tab').then((m) => ({ default: m.MembersTab })),
);
const PhotosTab = lazy(() =>
  import('./photos-tab').then((m) => ({ default: m.PhotosTab })),
);

const TabPanelFallback = () => (
  <div className="tb-card rounded-2xl p-6 text-sm text-ink-muted">
    Đang tải phân mục…
  </div>
);

const InlinePanelFallback = () => (
  <div className="mt-4 rounded-xl border border-black/8 bg-paper/75 p-4 text-xs text-ink-muted">
    Đang tải…
  </div>
);

const MapPanelFallback = () => (
  <div className="tb-card flex h-full w-full items-center justify-center rounded-2xl bg-subtle text-xs text-ink-muted">
    Đang tải bản đồ…
  </div>
);
import {
  addTripPlaceApi,
  completeTripApi,
  createDayProposalApi,
  deleteTripApi,
  fetchDayProposalsApi,
  fetchTripDetail,
  finalizeTripDayApi,
  removeTripPlaceApi,
  reorderTripPlacesApi,
  restoreDayRevisionApi,
  startTripApi,
  unfinalizeTripDayApi,
  updateTripApi,
  updateTripPlaceApi,
} from './trips-api';
import { useTripRealtime } from './use-trip-realtime';

type WorkspaceTab =
  'itinerary' | 'bookings' | 'photos' | 'checklist' | 'expenses' | 'members';

const DAYS_PER_PAGE = 5;
const PLACES_PER_PAGE = 5;

const WORKSPACE_TABS: Array<{
  id: WorkspaceTab;
  label: string;
  ready: boolean;
}> = [
  { id: 'itinerary', label: 'Lịch trình & Bản đồ', ready: true },
  { id: 'bookings', label: 'Vé & Đặt chỗ', ready: true },
  { id: 'photos', label: 'Ảnh', ready: true },
  { id: 'checklist', label: 'Checklist', ready: true },
  { id: 'expenses', label: 'Chia tiền', ready: true },
  { id: 'members', label: 'Thành viên', ready: true },
];

const replaceDayInTrip = (
  trip: TripDetail,
  updatedDay: TripDay,
): TripDetail => ({
  ...trip,
  days: trip.days.map((day) => (day.id === updatedDay.id ? updatedDay : day)),
});

const TRANSPORT_MODES: TransportMode[] = ['motorbike', 'car', 'walking'];

const readSavedTransportMode = (tripId: string): TransportMode => {
  try {
    const saved = window.localStorage.getItem(
      `travelbag.transportMode.${tripId}`,
    );
    if (saved === 'motorbike' || saved === 'car' || saved === 'walking') {
      return saved;
    }
  } catch {
    // Ignore storage unavailability
  }
  return 'motorbike';
};

export const TripDetailPage = () => {
  const { user } = useAuth();
  const { isOnline } = usePwaStatus();
  const { tripId = '' } = useParams();
  const navigate = useNavigate();
  const queryClient = useQueryClient();
  const toast = useToast();

  const [activeTab, setActiveTab] = useState<WorkspaceTab>('itinerary');
  const [highlightedBookingId, setHighlightedBookingId] = useState<
    string | null
  >(null);
  const [selectedDayId, setSelectedDayId] = useState<string>('');
  const [dayPage, setDayPage] = useState(1);
  const [placesPage, setPlacesPage] = useState(1);
  const [showAllPlaces, setShowAllPlaces] = useState(false);
  const [historyOpen, setHistoryOpen] = useState(false);
  const [proposalsOpen, setProposalsOpen] = useState(false);
  const [selectedPlaceId, setSelectedPlaceId] = useState<string | null>(null);
  const [mapScope, setMapScope] = useState<'day' | 'trip'>('day');
  const [mobileItineraryView, setMobileItineraryView] = useState<
    'list' | 'map'
  >('list');
  const [editModalOpen, setEditModalOpen] = useState(false);
  const [optimizeModalOpen, setOptimizeModalOpen] = useState(false);
  const [transportMode, setTransportMode] = useState<TransportMode>(() =>
    readSavedTransportMode(tripId),
  );
  const [conflictMessage, setConflictMessage] = useState<string | null>(null);
  const [actionError, setActionError] = useState<string | null>(null);

  const queryKey = useMemo(() => ['trips', 'detail', tripId], [tripId]);

  const {
    data: trip,
    isLoading,
    isError,
    refetch,
  } = useQuery({
    queryKey,
    queryFn: () =>
      fetchWithOfflineFallback(user?.id, `trip-detail:${tripId}`, () =>
        fetchTripDetail(tripId),
      ),
    enabled: tripId.length > 0,
  });

  const { connected: realtimeConnected, onlineUsers } = useTripRealtime(
    trip?.id,
  );

  useEffect(() => {
    if (!trip || trip.days.length === 0) {
      return;
    }
    if (!trip.days.some((day) => day.id === selectedDayId)) {
      setSelectedDayId(trip.days[0].id);
    }
  }, [trip, selectedDayId]);

  const activeDay = useMemo(
    () => trip?.days.find((day) => day.id === selectedDayId) ?? trip?.days[0],
    [trip, selectedDayId],
  );

  const totalDayPages = Math.max(
    1,
    Math.ceil((trip?.days.length ?? 0) / DAYS_PER_PAGE),
  );
  const safeDayPage = Math.min(dayPage, totalDayPages);
  const visibleDays = useMemo(() => {
    const days = trip?.days ?? [];
    const start = (safeDayPage - 1) * DAYS_PER_PAGE;
    return days.slice(start, start + DAYS_PER_PAGE);
  }, [trip, safeDayPage]);

  const totalPlaces = activeDay?.places.length ?? 0;
  const totalPlacesPages = Math.max(
    1,
    Math.ceil(totalPlaces / PLACES_PER_PAGE),
  );
  const safePlacesPage = Math.min(placesPage, totalPlacesPages);
  const placesOffset = showAllPlaces
    ? 0
    : (safePlacesPage - 1) * PLACES_PER_PAGE;
  const visiblePlaces = useMemo(() => {
    const places = activeDay?.places ?? [];
    if (showAllPlaces || places.length <= PLACES_PER_PAGE) {
      return places;
    }
    return places.slice(placesOffset, placesOffset + PLACES_PER_PAGE);
  }, [activeDay, placesOffset, showAllPlaces]);

  const timeWarnings = useMemo(
    () => getPlaceTimeWarnings(activeDay?.places ?? []),
    [activeDay],
  );

  const needsTimeSort = useMemo(
    () => Boolean(activeDay && !isDayChronological(activeDay.places)),
    [activeDay],
  );

  const canManageTripItinerary =
    isOnline &&
    Boolean(trip) &&
    (trip?.role === 'owner' || trip?.role === 'editor') &&
    trip?.status !== 'completed';

  const requireApproval = Boolean(trip?.requireApproval);
  const isDayFinalized = Boolean(activeDay?.isFinalized);
  const canDirectEditItinerary =
    isOnline &&
    Boolean(trip) &&
    trip?.status !== 'completed' &&
    !isDayFinalized &&
    (trip?.role === 'owner' || (trip?.role === 'editor' && !requireApproval));
  const canProposeItinerary =
    isOnline &&
    Boolean(trip) &&
    trip?.status !== 'completed' &&
    !canDirectEditItinerary &&
    (trip?.role === 'editor' || (trip?.role === 'member' && requireApproval));
  const canEditItinerary = canDirectEditItinerary || canProposeItinerary;
  const canUnfinalizeDay =
    isOnline &&
    Boolean(trip) &&
    trip?.role === 'owner' &&
    trip?.status !== 'completed';

  const { data: pendingProposalsData } = useQuery({
    queryKey: [
      'trips',
      'day-proposals',
      tripId,
      activeDay?.id ?? '',
      'pending',
    ],
    queryFn: () => fetchDayProposalsApi(tripId, activeDay!.id, 'pending'),
    enabled: Boolean(trip && activeDay?.id),
    retry: false,
  });
  const pendingProposalCount = Array.isArray(pendingProposalsData)
    ? pendingProposalsData.length
    : 0;

  const { data: rawTripBookings } = useQuery({
    queryKey: ['trips', 'bookings', tripId],
    queryFn: () =>
      fetchWithOfflineFallback(user?.id, `trip-bookings:${tripId}`, () =>
        fetchTripBookingsApi(tripId),
      ),
    enabled: Boolean(trip),
    retry: false,
  });
  const activeDayBookings = useMemo(() => {
    if (!activeDay?.date || !Array.isArray(rawTripBookings)) {
      return [];
    }
    return rawTripBookings.filter(
      (booking) =>
        booking.status !== 'cancelled' && booking.startDate === activeDay.date,
    );
  }, [rawTripBookings, activeDay?.date]);

  const locationBias = useMemo(() => {
    const searchPool = [
      ...(activeDay?.places ?? []),
      ...(trip?.days.flatMap((day) => day.places) ?? []),
    ];
    for (let index = searchPool.length - 1; index >= 0; index -= 1) {
      const candidate = searchPool[index];
      if (
        typeof candidate.latitude === 'number' &&
        typeof candidate.longitude === 'number'
      ) {
        return {
          latitude: candidate.latitude,
          longitude: candidate.longitude,
          radiusMeters: 25_000,
        };
      }
    }
    return undefined;
  }, [activeDay, trip]);

  const handleChangeTransportMode = (nextMode: TransportMode) => {
    setTransportMode(nextMode);
    try {
      window.localStorage.setItem(
        `travelbag.transportMode.${tripId}`,
        nextMode,
      );
    } catch {
      // Ignore storage unavailability
    }
  };

  const activeDayLocated = useMemo(
    () => (activeDay?.places ?? []).filter(hasCoordinates),
    [activeDay?.places],
  );

  const activeDayCoordsKey = useMemo(
    () =>
      activeDayLocated
        .map(
          (item) => `${item.latitude.toFixed(5)},${item.longitude.toFixed(5)}`,
        )
        .join('|'),
    [activeDayLocated],
  );

  const { data: roadRoute } = useQuery({
    queryKey: [
      'trips',
      'road-route',
      activeDayCoordsKey,
      TRANSPORT_MODE_META[transportMode].osrmProfile,
    ],
    queryFn: () => fetchDayRoadRoute(activeDayLocated, transportMode),
    enabled: activeTab === 'itinerary' && activeDayLocated.length >= 2,
    staleTime: 10 * 60_000,
    retry: false,
  });

  const dayRouteSummary = useMemo(
    () =>
      computeDayRouteSummary(
        activeDay?.places ?? [],
        transportMode,
        roadRoute?.legs,
      ),
    [activeDay?.places, transportMode, roadRoute?.legs],
  );

  const weatherSignature = useMemo(() => {
    const days = trip?.days ?? [];
    const fallbackPlace = days
      .flatMap((day) => day.places)
      .find(hasCoordinates);
    const fallback = fallbackPlace
      ? { latitude: fallbackPlace.latitude, longitude: fallbackPlace.longitude }
      : undefined;

    return days
      .map((day) => {
        const zones = clusterDayWeatherZones(day.places, fallback);
        const zoneKeys = zones
          .map(
            (zone) =>
              `${zone.latitude.toFixed(1)},${zone.longitude.toFixed(1)}`,
          )
          .sort()
          .join(';');
        return `${day.id}:${day.date}:${zoneKeys}`;
      })
      .join('|');
  }, [trip?.days]);

  const { data: tripWeather = {} } = useQuery({
    queryKey: ['trips', 'weather', tripId, weatherSignature],
    queryFn: () =>
      fetchWithOfflineFallback(user?.id, `trip-weather:${tripId}`, () =>
        fetchTripWeatherApi(trip?.days ?? []),
      ),
    enabled: Boolean(trip && activeTab === 'itinerary'),
    staleTime: 30 * 60_000,
    retry: false,
  });

  const activeDayWeather = activeDay
    ? (tripWeather[activeDay.id] ?? null)
    : null;

  const stopWeatherByPlaceId = useMemo(() => {
    const map: Record<string, ZoneWeatherReading> = {};
    if (!activeDayWeather || !activeDayWeather.isMultiZone) {
      return map;
    }
    for (const zone of activeDayWeather.zones) {
      for (const placeId of zone.placeIds) {
        map[placeId] = zone;
      }
    }
    return map;
  }, [activeDayWeather]);

  const mapStops: MapStop[] = useMemo(() => {
    if (!trip) {
      return [];
    }
    if (mapScope === 'trip') {
      return trip.days.flatMap((day) =>
        day.places.map((place, index) => ({
          place,
          orderLabel: `${day.dayNumber}.${index + 1}`,
          dayNumber: day.dayNumber,
        })),
      );
    }
    if (!activeDay) {
      return [];
    }
    return activeDay.places.map((place, index) => ({
      place,
      orderLabel: String(index + 1),
      dayNumber: activeDay.dayNumber,
    }));
  }, [trip, activeDay, mapScope]);

  const handleMutationError = (error: unknown) => {
    if (error instanceof ApiClientError && error.status === 409) {
      const versionNote = error.currentVersion
        ? ` (phiên bản hiện tại v${error.currentVersion})`
        : '';
      setConflictMessage(
        `Lịch trình vừa được thành viên khác cập nhật${versionNote}. Tải lại bản mới nhất để tiếp tục chỉnh sửa mà không mất dữ liệu.`,
      );
      setActionError(null);
      return;
    }
    if (error instanceof ApiClientError) {
      setActionError(error.message);
      return;
    }
    setActionError('Không thể cập nhật lịch trình. Vui lòng thử lại.');
  };

  const applyDayUpdate = (updatedDay: TripDay) => {
    setConflictMessage(null);
    setActionError(null);
    queryClient.setQueryData<TripDetail>(queryKey, (current) =>
      current ? replaceDayInTrip(current, updatedDay) : current,
    );
    void queryClient.invalidateQueries({ queryKey: ['trips', 'summaries'] });
    void queryClient.invalidateQueries({
      queryKey: ['trips', 'day-history', tripId, updatedDay.id],
    });
  };

  const addPlaceMutation = useMutation({
    mutationFn: (params: { dayId: string; input: AddTripPlaceInput }) =>
      addTripPlaceApi(tripId, params.dayId, params.input),
    onMutate: (params) => {
      const currentTrip = queryClient.getQueryData<TripDetail>(queryKey);
      const currentDay = currentTrip?.days.find((d) => d.id === params.dayId);
      return {
        existingIds: new Set((currentDay?.places ?? []).map((p) => p.id)),
      };
    },
    onSuccess: (updatedDay, _variables, context) => {
      applyDayUpdate(updatedDay);
      const added =
        updatedDay.places.find((item) => !context?.existingIds.has(item.id)) ??
        updatedDay.places[updatedDay.places.length - 1];
      if (added) {
        setSelectedPlaceId(added.id);
      }
    },
    onError: handleMutationError,
  });

  const updatePlaceMutation = useMutation({
    mutationFn: (params: {
      dayId: string;
      placeId: string;
      input: UpdateTripPlaceInput;
    }) =>
      updateTripPlaceApi(tripId, params.dayId, params.placeId, params.input),
    onSuccess: applyDayUpdate,
    onError: handleMutationError,
  });

  const removePlaceMutation = useMutation({
    mutationFn: (params: {
      dayId: string;
      placeId: string;
      expectedVersion: number;
    }) =>
      removeTripPlaceApi(
        tripId,
        params.dayId,
        params.placeId,
        params.expectedVersion,
      ),
    onSuccess: (updatedDay, variables) => {
      applyDayUpdate(updatedDay);
      if (selectedPlaceId === variables.placeId) {
        setSelectedPlaceId(null);
      }
    },
    onError: handleMutationError,
  });

  const reorderMutation = useMutation({
    mutationFn: (params: {
      dayId: string;
      placeIds: string[];
      expectedVersion: number;
    }) =>
      reorderTripPlacesApi(
        tripId,
        params.dayId,
        params.placeIds,
        params.expectedVersion,
      ),
    onMutate: async (params) => {
      await queryClient.cancelQueries({ queryKey });
      const previous = queryClient.getQueryData<TripDetail>(queryKey);
      if (previous) {
        queryClient.setQueryData<TripDetail>(queryKey, {
          ...previous,
          days: previous.days.map((day) => {
            if (day.id !== params.dayId) {
              return day;
            }
            const byId = new Map(day.places.map((item) => [item.id, item]));
            const nextPlaces = params.placeIds
              .map((id, position) => {
                const place = byId.get(id);
                return place ? { ...place, position } : null;
              })
              .filter(
                (item): item is NonNullable<typeof item> => item !== null,
              );
            return { ...day, places: nextPlaces };
          }),
        });
      }
      return { previous };
    },
    onSuccess: applyDayUpdate,
    onError: (error, _variables, context) => {
      if (context?.previous) {
        queryClient.setQueryData(queryKey, context.previous);
      }
      handleMutationError(error);
    },
  });

  const lifecycleMutation = useMutation({
    mutationFn: (params: { action: 'start' | 'complete'; version: number }) =>
      params.action === 'start'
        ? startTripApi(tripId, params.version)
        : completeTripApi(tripId, params.version),
    onSuccess: (updatedTrip) => {
      setConflictMessage(null);
      setActionError(null);
      queryClient.setQueryData(queryKey, updatedTrip);
      void queryClient.invalidateQueries({ queryKey: ['trips', 'summaries'] });
    },
    onError: handleMutationError,
  });

  const updateTripMutation = useMutation({
    mutationFn: (payload: UpdateTripInput) => updateTripApi(tripId, payload),
    onSuccess: (updatedTrip) => {
      setConflictMessage(null);
      setActionError(null);
      queryClient.setQueryData(queryKey, updatedTrip);
      void queryClient.invalidateQueries({ queryKey: ['trips', 'summaries'] });
    },
    onError: handleMutationError,
  });

  const deleteTripMutation = useMutation({
    mutationFn: (version: number) => deleteTripApi(tripId, version),
    onSuccess: () => {
      void queryClient.invalidateQueries({ queryKey: ['trips', 'summaries'] });
      navigate('/trips', { replace: true });
    },
    onError: handleMutationError,
  });

  const finalizeDayMutation = useMutation({
    mutationFn: (params: {
      dayId: string;
      action: 'finalize' | 'unfinalize';
      expectedVersion: number;
    }) =>
      params.action === 'finalize'
        ? finalizeTripDayApi(tripId, params.dayId, params.expectedVersion)
        : unfinalizeTripDayApi(tripId, params.dayId, params.expectedVersion),
    onSuccess: (updatedDay, variables) => {
      applyDayUpdate(updatedDay);
      toast.success(
        variables.action === 'finalize'
          ? `Đã chốt lịch trình Ngày ${updatedDay.dayNumber}.`
          : `Đã mở khoá chỉnh sửa Ngày ${updatedDay.dayNumber}.`,
      );
    },
    onError: handleMutationError,
  });

  const restoreRevisionMutation = useMutation({
    mutationFn: (params: {
      dayId: string;
      targetVersion: number;
      expectedVersion: number;
    }) =>
      restoreDayRevisionApi(
        tripId,
        params.dayId,
        params.targetVersion,
        params.expectedVersion,
      ),
    onSuccess: (updatedDay, variables) => {
      applyDayUpdate(updatedDay);
      toast.success(
        `Đã khôi phục Ngày ${updatedDay.dayNumber} về phiên bản v${variables.targetVersion}.`,
      );
    },
    onError: handleMutationError,
  });

  const createProposalMutation = useMutation({
    mutationFn: (params: {
      dayId: string;
      action: ChangeRequestAction;
      payload: Record<string, unknown>;
      baseVersion: number;
    }) =>
      createDayProposalApi(tripId, params.dayId, {
        action: params.action,
        payload: params.payload,
        baseVersion: params.baseVersion,
      }),
    onSuccess: (created, variables) => {
      setConflictMessage(null);
      setActionError(null);
      setProposalsOpen(true);
      void queryClient.invalidateQueries({
        queryKey: ['trips', 'day-proposals', tripId, variables.dayId],
      });
      toast.success(
        created.supersededCount && created.supersededCount > 0
          ? 'Đã cập nhật đề xuất mới nhất thay cho bản cũ đang chờ duyệt.'
          : 'Đã gửi đề xuất chỉnh sửa để cả nhóm bình chọn và chủ chuyến đi duyệt.',
      );
    },
    onError: handleMutationError,
  });

  const sensors = useSensors(
    useSensor(PointerSensor, { activationConstraint: { distance: 6 } }),
    useSensor(KeyboardSensor, {
      coordinateGetter: sortableKeyboardCoordinates,
    }),
  );

  const handleDragEnd = (event: DragEndEvent) => {
    if (!activeDay || !canEditItinerary) {
      return;
    }
    const { active, over } = event;
    if (!over || active.id === over.id) {
      return;
    }

    const oldIndex = activeDay.places.findIndex(
      (item) => item.id === active.id,
    );
    const newIndex = activeDay.places.findIndex((item) => item.id === over.id);
    if (oldIndex < 0 || newIndex < 0) {
      return;
    }

    const reordered = arrayMove(activeDay.places, oldIndex, newIndex);
    const placeIds = reordered.map((item) => item.id);
    if (canProposeItinerary) {
      createProposalMutation.mutate({
        dayId: activeDay.id,
        action: 'places_reordered',
        payload: { placeIds },
        baseVersion: activeDay.version,
      });
      return;
    }
    reorderMutation.mutate({
      dayId: activeDay.id,
      placeIds,
      expectedVersion: activeDay.version,
    });
  };

  const handleSelectPlaceFromMap = (placeId: string) => {
    setSelectedPlaceId(placeId);
    if (trip) {
      const ownerDayIndex = trip.days.findIndex((day) =>
        day.places.some((place) => place.id === placeId),
      );
      if (ownerDayIndex >= 0) {
        const ownerDay = trip.days[ownerDayIndex];
        const targetDayPage = Math.floor(ownerDayIndex / DAYS_PER_PAGE) + 1;
        setDayPage(targetDayPage);
        if (ownerDay.id !== selectedDayId) {
          setSelectedDayId(ownerDay.id);
        }
        const placeIndex = ownerDay.places.findIndex(
          (place) => place.id === placeId,
        );
        if (placeIndex >= 0 && !showAllPlaces) {
          setPlacesPage(Math.floor(placeIndex / PLACES_PER_PAGE) + 1);
        }
      }
    }
    const element = document.querySelector(`[data-stop-id="${placeId}"]`);
    if (element && typeof element.scrollIntoView === 'function') {
      element.scrollIntoView({ behavior: 'smooth', block: 'nearest' });
    }
  };

  const anyMutating =
    addPlaceMutation.isPending ||
    updatePlaceMutation.isPending ||
    removePlaceMutation.isPending ||
    reorderMutation.isPending ||
    finalizeDayMutation.isPending ||
    restoreRevisionMutation.isPending ||
    createProposalMutation.isPending;

  return (
    <AppShell>
      <div className="space-y-6">
        <Link
          to="/trips"
          className="inline-flex items-center gap-1.5 text-xs font-medium text-ink-muted transition-colors hover:text-ink"
        >
          <ArrowLeft
            className="size-3.5 shrink-0"
            strokeWidth={1.5}
            absoluteStrokeWidth
            aria-hidden="true"
          />
          <span>Quay lại danh sách chuyến đi</span>
        </Link>

        {isLoading ? (
          <div aria-label="Đang tải chi tiết chuyến đi" className="space-y-6">
            <div className="space-y-3 border-b border-black/8 pb-5">
              <div className="h-8 w-64 rounded-lg bg-subtle" />
              <div className="flex gap-4">
                <div className="h-4 w-36 rounded bg-subtle" />
                <div className="h-4 w-24 rounded bg-subtle" />
              </div>
              <div className="flex gap-4 pt-3">
                <div className="h-5 w-28 rounded bg-subtle" />
                <div className="h-5 w-16 rounded bg-subtle" />
                <div className="h-5 w-20 rounded bg-subtle" />
              </div>
            </div>
            <div className="grid grid-cols-1 gap-6 lg:grid-cols-[minmax(0,1.08fr)_minmax(0,0.92fr)]">
              <div className="space-y-3">
                <div className="flex gap-2">
                  <div className="h-12 w-28 rounded-xl bg-subtle" />
                  <div className="h-12 w-28 rounded-xl bg-subtle" />
                </div>
                <div className="tb-card h-24 rounded-xl p-4" />
                <div className="tb-card h-24 rounded-xl p-4" />
              </div>
              <div className="tb-card h-[420px] rounded-2xl bg-subtle lg:h-[540px]" />
            </div>
          </div>
        ) : isError || !trip ? (
          <div className="flex items-center gap-2 rounded-2xl border border-danger/20 bg-danger-soft p-6 text-sm text-danger">
            <AlertCircle
              className="size-4 shrink-0"
              strokeWidth={1.75}
              absoluteStrokeWidth
              aria-hidden="true"
            />
            <span>
              Không tìm thấy chuyến đi hoặc bạn không có quyền truy cập
            </span>
          </div>
        ) : (
          <>
            <header className="space-y-4">
              <div className="flex flex-col gap-4 sm:flex-row sm:items-start sm:justify-between">
                <div className="min-w-0">
                  <div className="flex flex-wrap items-center gap-2.5">
                    <h1 className="font-display text-[1.75rem] leading-[1.15] font-medium tracking-[-0.02em] text-balance text-ink sm:text-[2rem]">
                      {trip.name}
                    </h1>
                    <span
                      className={`inline-flex shrink-0 items-center gap-1.5 rounded-full px-2.5 py-0.5 text-xs font-medium whitespace-nowrap ${
                        trip.status === 'active'
                          ? 'bg-success-soft text-success'
                          : 'bg-subtle text-ink-secondary'
                      }`}
                    >
                      <span
                        aria-hidden="true"
                        className={`size-1.5 shrink-0 rounded-full ${
                          trip.status === 'active'
                            ? 'bg-success'
                            : trip.status === 'completed'
                              ? 'bg-ink-muted'
                              : 'bg-accent'
                        }`}
                      />
                      {tripStatusLabel(trip.status)}
                    </span>
                  </div>
                  <div className="mt-2 flex flex-wrap items-center gap-x-4 gap-y-1.5 text-xs text-ink-secondary">
                    <span className="inline-flex items-center gap-1.5 font-mono tabular-nums">
                      <Calendar
                        className="size-3.5 shrink-0 text-ink-muted"
                        strokeWidth={1.5}
                        absoluteStrokeWidth
                        aria-hidden="true"
                      />
                      {formatDateRangeVi(trip.startDate, trip.numberOfDays)} ·{' '}
                      {trip.numberOfDays} ngày
                    </span>
                    <span className="inline-flex items-center gap-1.5 tabular-nums">
                      <Users
                        className="size-3.5 shrink-0 text-ink-muted"
                        strokeWidth={1.5}
                        absoluteStrokeWidth
                        aria-hidden="true"
                      />
                      {trip.memberCount} thành viên
                    </span>
                    <span className="text-ink-muted">
                      {tripRoleLabel(trip.role)}
                    </span>
                    {realtimeConnected ? (
                      <span
                        data-testid="presence-indicator"
                        className="inline-flex items-center gap-1.5 text-[11px] font-medium whitespace-nowrap text-success"
                      >
                        <span className="size-1.5 shrink-0 rounded-full bg-success" />
                        <span>
                          {onlineUsers.length > 0
                            ? `Đang xem (${onlineUsers.length}): ${onlineUsers.map((entry) => entry.name).join(', ')}`
                            : 'Đồng bộ trực tiếp'}
                        </span>
                      </span>
                    ) : null}
                  </div>
                </div>

                {trip.role === 'owner' || trip.role === 'editor' ? (
                  <div className="flex shrink-0 flex-wrap items-center gap-1.5">
                    {trip.role === 'owner' && trip.status !== 'completed' ? (
                      <button
                        type="button"
                        disabled={updateTripMutation.isPending}
                        onClick={() =>
                          updateTripMutation.mutate(
                            {
                              requireApproval: !requireApproval,
                              expectedVersion: trip.version,
                            },
                            {
                              onSuccess: (updated) => {
                                toast.success(
                                  updated.requireApproval
                                    ? 'Đã bật chế độ bình chọn & duyệt chỉnh sửa lịch trình.'
                                    : 'Đã tắt chế độ bắt buộc duyệt chỉnh sửa.',
                                );
                              },
                            },
                          )
                        }
                        className={`inline-flex items-center gap-1.5 rounded-lg py-1.5 ps-2.5 pe-3 text-xs font-medium transition-colors disabled:opacity-60 ${
                          requireApproval
                            ? 'bg-success-soft text-success hover:bg-success/15'
                            : 'text-ink-secondary hover:bg-black/5 hover:text-ink'
                        }`}
                      >
                        <ShieldCheck
                          className="size-3.5 shrink-0"
                          strokeWidth={1.75}
                          absoluteStrokeWidth
                          aria-hidden="true"
                        />
                        <span>
                          {requireApproval
                            ? 'Chế độ duyệt: Bật'
                            : 'Chế độ duyệt: Tắt'}
                        </span>
                      </button>
                    ) : null}
                    {trip.status !== 'completed' ? (
                      <button
                        type="button"
                        onClick={() => setEditModalOpen(true)}
                        className="inline-flex items-center gap-1.5 rounded-lg py-1.5 ps-2.5 pe-3 text-xs font-medium text-ink-secondary transition-colors hover:bg-black/5 hover:text-ink"
                      >
                        <Pencil
                          className="size-3.5 shrink-0"
                          strokeWidth={1.75}
                          absoluteStrokeWidth
                          aria-hidden="true"
                        />
                        <span>Chỉnh sửa</span>
                      </button>
                    ) : null}
                    {trip.status === 'draft' ? (
                      <button
                        type="button"
                        disabled={lifecycleMutation.isPending}
                        onClick={() =>
                          lifecycleMutation.mutate({
                            action: 'start',
                            version: trip.version,
                          })
                        }
                        className="inline-flex items-center gap-1.5 rounded-lg bg-ink py-1.5 ps-3 pe-3.5 text-xs font-medium text-white transition-colors hover:bg-ink/90 disabled:opacity-60"
                      >
                        <Play
                          className="size-3.5 shrink-0 translate-x-[1px]"
                          strokeWidth={1.75}
                          absoluteStrokeWidth
                          aria-hidden="true"
                        />
                        <span>Bắt đầu chuyến đi</span>
                      </button>
                    ) : null}
                    {trip.status === 'active' ? (
                      <button
                        type="button"
                        disabled={lifecycleMutation.isPending}
                        onClick={() =>
                          lifecycleMutation.mutate({
                            action: 'complete',
                            version: trip.version,
                          })
                        }
                        className="inline-flex items-center gap-1.5 rounded-lg bg-ink py-1.5 ps-3 pe-3.5 text-xs font-medium text-white transition-colors hover:bg-ink/90 disabled:opacity-60"
                      >
                        <CheckCircle2
                          className="size-3.5 shrink-0"
                          strokeWidth={1.75}
                          absoluteStrokeWidth
                          aria-hidden="true"
                        />
                        <span>Hoàn thành chuyến đi</span>
                      </button>
                    ) : null}
                  </div>
                ) : null}
              </div>

              {trip.note ? (
                <p className="max-w-[68ch] text-sm leading-relaxed text-pretty break-words text-ink-secondary">
                  {trip.note}
                </p>
              ) : null}

              <div
                role="tablist"
                aria-label="Phân mục chuyến đi"
                className="tb-scrollbar-none flex items-center gap-1 overflow-x-auto border-b border-black/10"
              >
                {WORKSPACE_TABS.map((tab) => {
                  const active = activeTab === tab.id;
                  return (
                    <button
                      key={tab.id}
                      type="button"
                      role="tab"
                      aria-selected={active}
                      onClick={() => setActiveTab(tab.id)}
                      className={`relative shrink-0 px-3 py-2.5 text-sm font-medium whitespace-nowrap transition-colors ${
                        active
                          ? 'text-ink after:absolute after:inset-x-1.5 after:bottom-0 after:h-[2px] after:rounded-full after:bg-accent'
                          : 'text-ink-muted hover:text-ink'
                      }`}
                    >
                      {tab.label}
                    </button>
                  );
                })}
              </div>
            </header>

            {conflictMessage ? (
              <div
                role="alert"
                className="flex flex-col items-start justify-between gap-3 rounded-xl border border-accent/30 bg-accent-soft px-4 py-3 text-sm text-accent-hover sm:flex-row sm:items-center"
              >
                <div className="flex items-start gap-2">
                  <AlertCircle
                    className="mt-0.5 size-4 shrink-0"
                    strokeWidth={1.7}
                    aria-hidden="true"
                  />
                  <span>{conflictMessage}</span>
                </div>
                <button
                  type="button"
                  onClick={() => {
                    setConflictMessage(null);
                    void refetch();
                  }}
                  className="inline-flex shrink-0 items-center gap-1.5 rounded-lg bg-accent px-3 py-1.5 text-xs font-medium text-white hover:bg-accent-hover"
                >
                  <RefreshCw
                    className="size-3.5"
                    strokeWidth={1.7}
                    aria-hidden="true"
                  />
                  <span>Tải bản mới nhất</span>
                </button>
              </div>
            ) : null}

            {actionError ? (
              <div
                role="alert"
                className="flex items-center justify-between gap-2 rounded-xl border border-danger/20 bg-danger-soft px-4 py-3 text-sm text-danger"
              >
                <div className="flex items-center gap-2">
                  <AlertCircle
                    className="size-4 shrink-0"
                    strokeWidth={1.6}
                    aria-hidden="true"
                  />
                  <span>{actionError}</span>
                </div>
                <button
                  type="button"
                  onClick={() => setActionError(null)}
                  className="text-xs font-medium underline"
                >
                  Đóng
                </button>
              </div>
            ) : null}

            {activeTab === 'itinerary' && activeDay ? (
              <>
                <div className="grid grid-cols-1 gap-6 pb-20 lg:grid-cols-[minmax(0,1.06fr)_minmax(0,0.94fr)] lg:pb-0">
                  <section
                    className={`min-w-0 space-y-5 ${
                      mobileItineraryView === 'map' ? 'hidden lg:block' : ''
                    }`}
                  >
                    <div className="space-y-2">
                      <div className="tb-scrollbar-none flex items-stretch gap-2 overflow-x-auto py-0.5">
                        {visibleDays.map((day) => {
                          const active = day.id === activeDay.id;
                          return (
                            <button
                              key={day.id}
                              type="button"
                              onClick={() => {
                                setSelectedDayId(day.id);
                                setSelectedPlaceId(null);
                                setPlacesPage(1);
                              }}
                              className={`shrink-0 rounded-xl px-3.5 py-2 text-start transition-colors ${
                                active
                                  ? 'tb-card border-accent/55 bg-surface text-ink'
                                  : 'border border-transparent bg-subtle/65 text-ink-secondary hover:bg-subtle hover:text-ink'
                              }`}
                            >
                              <span className="flex items-center justify-between gap-2.5 text-xs font-medium">
                                <span className="inline-flex items-center gap-1">
                                  <span
                                    className={
                                      active ? 'font-semibold text-accent' : ''
                                    }
                                  >
                                    Ngày {day.dayNumber}
                                  </span>
                                  {day.isFinalized ? (
                                    <Lock
                                      className="size-3 text-success"
                                      strokeWidth={1.75}
                                      aria-label="Đã chốt"
                                    />
                                  ) : null}
                                </span>
                                {tripWeather[day.id] ? (
                                  <DayTabWeatherChip
                                    summary={tripWeather[day.id]}
                                  />
                                ) : null}
                              </span>
                              <span className="mt-0.5 block font-mono text-[11px] text-ink-muted tabular-nums">
                                {formatDateVi(day.date)} · {day.places.length}{' '}
                                điểm
                              </span>
                            </button>
                          );
                        })}
                      </div>

                      {totalDayPages > 1 ? (
                        <div
                          data-testid="days-pagination"
                          className="flex items-center justify-between text-xs text-ink-secondary"
                        >
                          <span className="font-mono tabular-nums">
                            Ngày {(safeDayPage - 1) * DAYS_PER_PAGE + 1}–
                            {Math.min(
                              safeDayPage * DAYS_PER_PAGE,
                              trip.days.length,
                            )}{' '}
                            / {trip.days.length}
                          </span>
                          <div className="flex items-center gap-1.5">
                            <button
                              type="button"
                              disabled={safeDayPage <= 1}
                              onClick={() =>
                                setDayPage((current) =>
                                  Math.max(1, current - 1),
                                )
                              }
                              aria-label="Trang ngày trước"
                              className="inline-flex items-center gap-1 rounded-lg px-2 py-1 text-xs font-medium text-ink-secondary transition-colors hover:bg-black/5 hover:text-ink disabled:opacity-40"
                            >
                              <ChevronLeft
                                className="size-3.5"
                                strokeWidth={1.75}
                                aria-hidden="true"
                              />
                              <span>Trước</span>
                            </button>
                            <span className="font-mono text-[11px] text-ink-muted tabular-nums">
                              {safeDayPage}/{totalDayPages}
                            </span>
                            <button
                              type="button"
                              disabled={safeDayPage >= totalDayPages}
                              onClick={() =>
                                setDayPage((current) =>
                                  Math.min(totalDayPages, current + 1),
                                )
                              }
                              aria-label="Trang ngày sau"
                              className="inline-flex items-center gap-1 rounded-lg px-2 py-1 text-xs font-medium text-ink-secondary transition-colors hover:bg-black/5 hover:text-ink disabled:opacity-40"
                            >
                              <span>Sau</span>
                              <ChevronRight
                                className="size-3.5"
                                strokeWidth={1.75}
                                aria-hidden="true"
                              />
                            </button>
                          </div>
                        </div>
                      ) : null}
                    </div>

                    <div className="space-y-4">
                      <div className="flex flex-wrap items-start justify-between gap-3 border-b border-black/8 pb-3.5">
                        <div className="min-w-0">
                          <div className="flex flex-wrap items-baseline gap-x-2.5 gap-y-1">
                            <h2 className="font-display text-xl leading-[1.2] font-medium tracking-[-0.015em] text-balance text-ink">
                              Ngày {activeDay.dayNumber}
                            </h2>
                            <span className="font-mono text-xs text-ink-muted tabular-nums">
                              {formatDateVi(activeDay.date)} ·{' '}
                              {activeDay.places.length} điểm
                            </span>
                            {isDayFinalized ? (
                              <span
                                data-testid="day-finalized-badge"
                                className="inline-flex shrink-0 items-center gap-1 rounded-full bg-success-soft px-2 py-0.5 text-[11px] font-medium whitespace-nowrap text-success"
                              >
                                <Lock
                                  className="size-3 shrink-0"
                                  strokeWidth={1.75}
                                  aria-hidden="true"
                                />
                                <span>Đã chốt</span>
                              </span>
                            ) : null}
                          </div>
                          <p className="mt-1 max-w-[60ch] text-xs leading-normal text-pretty text-ink-muted">
                            {!isOnline
                              ? 'Chế độ ngoại tuyến — đang hiển thị lịch trình đã lưu trên máy'
                              : canProposeItinerary
                                ? 'Chế độ đề xuất: thay đổi của bạn sẽ gửi để cả nhóm bình chọn và chủ chuyến đi duyệt'
                                : isDayFinalized
                                  ? activeDay.finalizedByName
                                    ? `Đã chốt bởi ${activeDay.finalizedByName} · ${canUnfinalizeDay ? 'chủ chuyến đi có thể mở khoá để chỉnh sửa tiếp' : 'chỉ chủ chuyến đi mới mở khoá lại được'}`
                                    : 'Lịch trình ngày này đã được chốt và tạm khoá chỉnh sửa'
                                  : canDirectEditItinerary
                                    ? 'Tìm địa điểm mới hoặc kéo tay cầm để sắp xếp lại thứ tự trong ngày'
                                    : 'Chế độ chỉ xem lịch trình'}
                          </p>
                        </div>
                        <div className="flex flex-wrap items-center gap-1">
                          {canEditItinerary && needsTimeSort ? (
                            <button
                              type="button"
                              disabled={anyMutating}
                              onClick={() => {
                                const placeIds = sortPlacesByTime(
                                  activeDay.places,
                                ).map((item) => item.id);
                                if (canProposeItinerary) {
                                  createProposalMutation.mutate({
                                    dayId: activeDay.id,
                                    action: 'places_reordered',
                                    payload: { placeIds },
                                    baseVersion: activeDay.version,
                                  });
                                  return;
                                }
                                reorderMutation.mutate({
                                  dayId: activeDay.id,
                                  placeIds,
                                  expectedVersion: activeDay.version,
                                });
                              }}
                              className="inline-flex items-center gap-1 rounded-lg bg-accent-soft px-2.5 py-1.5 text-xs font-medium text-accent-hover transition-colors hover:bg-accent/15 disabled:opacity-60"
                            >
                              <ArrowUpDown
                                className="size-3.5 shrink-0"
                                strokeWidth={1.75}
                                aria-hidden="true"
                              />
                              <span>Sắp xếp theo giờ</span>
                            </button>
                          ) : null}
                          <button
                            type="button"
                            onClick={() => setProposalsOpen((prev) => !prev)}
                            className={`inline-flex items-center gap-1 rounded-lg px-2.5 py-1.5 text-xs font-medium transition-colors ${
                              proposalsOpen
                                ? 'bg-accent text-white'
                                : pendingProposalCount > 0
                                  ? 'bg-accent-soft text-accent-hover hover:bg-accent/15'
                                  : 'text-ink-secondary hover:bg-black/5 hover:text-ink'
                            }`}
                          >
                            <GitPullRequest
                              className="size-3.5 shrink-0"
                              strokeWidth={1.75}
                              aria-hidden="true"
                            />
                            <span>
                              Đề xuất
                              {pendingProposalCount > 0
                                ? ` (${pendingProposalCount})`
                                : ''}
                            </span>
                          </button>
                          {canManageTripItinerary && !isDayFinalized ? (
                            <button
                              type="button"
                              disabled={anyMutating}
                              onClick={() =>
                                finalizeDayMutation.mutate({
                                  dayId: activeDay.id,
                                  action: 'finalize',
                                  expectedVersion: activeDay.version,
                                })
                              }
                              className="inline-flex items-center gap-1 rounded-lg px-2.5 py-1.5 text-xs font-medium text-success transition-colors hover:bg-success-soft disabled:opacity-60"
                            >
                              <Lock
                                className="size-3.5 shrink-0"
                                strokeWidth={1.75}
                                aria-hidden="true"
                              />
                              <span>Chốt ngày</span>
                            </button>
                          ) : null}
                          {isDayFinalized && canUnfinalizeDay ? (
                            <button
                              type="button"
                              disabled={anyMutating}
                              onClick={() =>
                                finalizeDayMutation.mutate({
                                  dayId: activeDay.id,
                                  action: 'unfinalize',
                                  expectedVersion: activeDay.version,
                                })
                              }
                              className="inline-flex items-center gap-1 rounded-lg px-2.5 py-1.5 text-xs font-medium text-accent-hover transition-colors hover:bg-accent-soft disabled:opacity-60"
                            >
                              <Unlock
                                className="size-3.5 shrink-0"
                                strokeWidth={1.75}
                                aria-hidden="true"
                              />
                              <span>Mở khoá</span>
                            </button>
                          ) : null}
                          <button
                            type="button"
                            onClick={() => setHistoryOpen((prev) => !prev)}
                            className={`inline-flex items-center gap-1 rounded-lg px-2.5 py-1.5 text-xs font-medium transition-colors ${
                              historyOpen
                                ? 'bg-ink text-white'
                                : 'text-ink-secondary hover:bg-black/5 hover:text-ink'
                            }`}
                          >
                            <History
                              className="size-3.5 shrink-0"
                              strokeWidth={1.75}
                              aria-hidden="true"
                            />
                            <span>Lịch sử</span>
                          </button>
                        </div>
                      </div>

                      {activeDayWeather ? (
                        <DayWeatherStrip summary={activeDayWeather} />
                      ) : null}

                      {activeDayBookings.length > 0 ? (
                        <div
                          data-testid="day-bookings-strip"
                          className="flex flex-wrap items-center gap-1.5 rounded-xl bg-subtle/60 px-3 py-2 text-xs"
                        >
                          <span className="inline-flex shrink-0 items-center gap-1 font-medium text-ink-secondary">
                            <Ticket
                              className="size-3.5 shrink-0 text-accent"
                              strokeWidth={1.5}
                              aria-hidden="true"
                            />
                            <span>Vé trong ngày:</span>
                          </span>
                          {activeDayBookings.map((booking) => (
                            <button
                              key={booking.id}
                              type="button"
                              onClick={() => {
                                setHighlightedBookingId(booking.id);
                                setActiveTab('bookings');
                              }}
                              className="inline-flex max-w-full items-center gap-1.5 rounded-lg bg-surface px-2.5 py-1 text-xs text-ink shadow-2xs transition-colors hover:text-accent"
                            >
                              <span className="max-w-[160px] truncate font-medium">
                                {booking.title}
                              </span>
                              {booking.startTime ? (
                                <span className="shrink-0 font-mono text-[11px] text-ink-muted tabular-nums">
                                  {booking.startTime}
                                </span>
                              ) : null}
                              {booking.confirmationCode ? (
                                <span className="shrink-0 rounded bg-accent-soft px-1.5 py-0.5 font-mono text-[10px] font-semibold text-accent-hover tabular-nums">
                                  {maskConfirmationCode(
                                    booking.confirmationCode,
                                  )}
                                </span>
                              ) : null}
                            </button>
                          ))}
                        </div>
                      ) : null}

                      {proposalsOpen ? (
                        <Suspense fallback={<InlinePanelFallback />}>
                          <DayProposalsPanel
                            tripId={trip.id}
                            day={activeDay}
                            onDayApproved={applyDayUpdate}
                            onClose={() => setProposalsOpen(false)}
                          />
                        </Suspense>
                      ) : null}

                      {historyOpen ? (
                        <Suspense fallback={<InlinePanelFallback />}>
                          <DayHistoryPanel
                            tripId={trip.id}
                            day={activeDay}
                            canRestore={canDirectEditItinerary}
                            restoring={restoreRevisionMutation.isPending}
                            onRestore={(targetVersion) =>
                              restoreRevisionMutation.mutate({
                                dayId: activeDay.id,
                                targetVersion,
                                expectedVersion: activeDay.version,
                              })
                            }
                            onClose={() => setHistoryOpen(false)}
                          />
                        </Suspense>
                      ) : null}

                      <PlaceSearchBox
                        dayVersion={activeDay.version}
                        locationBias={locationBias}
                        disabled={!canEditItinerary}
                        isAdding={
                          addPlaceMutation.isPending ||
                          createProposalMutation.isPending
                        }
                        onAddPlace={async (input) => {
                          if (canProposeItinerary) {
                            const { expectedVersion, ...rest } = input;
                            await createProposalMutation.mutateAsync({
                              dayId: activeDay.id,
                              action: 'place_added',
                              payload: rest,
                              baseVersion: expectedVersion,
                            });
                            return;
                          }
                          await addPlaceMutation.mutateAsync({
                            dayId: activeDay.id,
                            input,
                          });
                        }}
                      />

                      {dayRouteSummary.locatedCount >= 2 ? (
                        <div
                          data-testid="day-route-summary"
                          className="flex flex-wrap items-center justify-between gap-2.5 rounded-xl bg-subtle/75 px-3.5 py-2"
                        >
                          <div className="flex min-w-0 items-center gap-2 text-xs text-ink">
                            <Route
                              className="size-3.5 shrink-0 text-accent"
                              strokeWidth={1.75}
                              aria-hidden="true"
                            />
                            <span className="font-mono font-medium tabular-nums">
                              {dayRouteSummary.source === 'estimate' ? '~' : ''}
                              {formatDistanceKmVi(
                                dayRouteSummary.totalDistanceKm,
                              )}{' '}
                              ·{' '}
                              {dayRouteSummary.source === 'estimate' ? '~' : ''}
                              {formatDurationMinVi(
                                dayRouteSummary.totalDurationMin,
                              )}
                            </span>
                          </div>

                          <div className="flex flex-wrap items-center gap-2">
                            <div
                              role="group"
                              aria-label="Chọn phương tiện di chuyển"
                              className="inline-flex rounded-lg bg-black/5 p-0.5 text-[11px]"
                            >
                              {TRANSPORT_MODES.map((modeOption) => {
                                const active = transportMode === modeOption;
                                return (
                                  <button
                                    key={modeOption}
                                    type="button"
                                    aria-pressed={active}
                                    onClick={() =>
                                      handleChangeTransportMode(modeOption)
                                    }
                                    className={`inline-flex items-center gap-1 rounded-[6px] px-2 py-1 font-medium transition-colors ${
                                      active
                                        ? 'bg-surface text-ink shadow-2xs'
                                        : 'text-ink-secondary hover:text-ink'
                                    }`}
                                  >
                                    {modeOption === 'motorbike' ? (
                                      <Bike
                                        className="size-3 shrink-0"
                                        strokeWidth={1.5}
                                        aria-hidden="true"
                                      />
                                    ) : modeOption === 'car' ? (
                                      <Car
                                        className="size-3 shrink-0"
                                        strokeWidth={1.5}
                                        aria-hidden="true"
                                      />
                                    ) : (
                                      <Footprints
                                        className="size-3 shrink-0"
                                        strokeWidth={1.5}
                                        aria-hidden="true"
                                      />
                                    )}
                                    <span>
                                      {TRANSPORT_MODE_META[modeOption].label}
                                    </span>
                                  </button>
                                );
                              })}
                            </div>

                            {canEditItinerary &&
                            dayRouteSummary.locatedCount >= 3 ? (
                              <button
                                type="button"
                                disabled={anyMutating}
                                onClick={() => setOptimizeModalOpen(true)}
                                className="inline-flex shrink-0 items-center gap-1.5 rounded-lg bg-accent py-1.5 ps-2.5 pe-3 text-xs font-medium text-white transition-colors hover:bg-accent-hover disabled:opacity-60"
                              >
                                <Waypoints
                                  className="size-3.5 shrink-0"
                                  strokeWidth={1.75}
                                  aria-hidden="true"
                                />
                                <span>Tối ưu lộ trình</span>
                              </button>
                            ) : null}
                          </div>
                        </div>
                      ) : null}

                      {activeDay.places.length === 0 ? (
                        <div className="rounded-2xl border border-dashed border-black/15 bg-surface/70 p-8 text-center">
                          <p className="text-sm font-medium text-ink">
                            Chưa có địa điểm nào trong Ngày{' '}
                            {activeDay.dayNumber}
                          </p>
                          <p className="mt-1 text-xs text-ink-muted">
                            {canEditItinerary
                              ? 'Nhập tên địa điểm vào ô tìm kiếm phía trên hoặc bấm Thêm thủ công'
                              : isDayFinalized
                                ? 'Ngày này đã được chốt'
                                : 'Chủ chuyến đi hoặc biên tập viên chưa thêm địa điểm cho ngày này'}
                          </p>
                        </div>
                      ) : (
                        <>
                          <DndContext
                            sensors={sensors}
                            collisionDetection={closestCenter}
                            onDragEnd={handleDragEnd}
                          >
                            <SortableContext
                              items={visiblePlaces.map((item) => item.id)}
                              strategy={verticalListSortingStrategy}
                            >
                              <ol className="space-y-1.5">
                                {visiblePlaces.map((place, index) => {
                                  const nextPlace =
                                    activeDay.places[placesOffset + index + 1];
                                  const leg =
                                    dayRouteSummary.legsByFromId[place.id];
                                  const showLeg =
                                    Boolean(leg) &&
                                    hasCoordinates(place) &&
                                    Boolean(nextPlace) &&
                                    hasCoordinates(nextPlace) &&
                                    index < visiblePlaces.length - 1;

                                  return (
                                    <Fragment key={place.id}>
                                      <SortableStopCard
                                        place={place}
                                        index={placesOffset + index}
                                        dayVersion={activeDay.version}
                                        canEdit={canEditItinerary}
                                        selected={selectedPlaceId === place.id}
                                        busy={anyMutating}
                                        timeWarning={timeWarnings[place.id]}
                                        zoneWeather={
                                          stopWeatherByPlaceId[place.id] ?? null
                                        }
                                        onSelect={() =>
                                          setSelectedPlaceId(place.id)
                                        }
                                        onUpdate={async (placeId, input) => {
                                          if (canProposeItinerary) {
                                            const {
                                              expectedVersion,
                                              ...updates
                                            } = input;
                                            await createProposalMutation.mutateAsync(
                                              {
                                                dayId: activeDay.id,
                                                action: 'place_updated',
                                                payload: { placeId, updates },
                                                baseVersion: expectedVersion,
                                              },
                                            );
                                            return;
                                          }
                                          await updatePlaceMutation.mutateAsync(
                                            {
                                              dayId: activeDay.id,
                                              placeId,
                                              input,
                                            },
                                          );
                                        }}
                                        onDelete={(placeId) => {
                                          if (canProposeItinerary) {
                                            createProposalMutation.mutate({
                                              dayId: activeDay.id,
                                              action: 'place_removed',
                                              payload: { placeId },
                                              baseVersion: activeDay.version,
                                            });
                                            return;
                                          }
                                          removePlaceMutation.mutate({
                                            dayId: activeDay.id,
                                            placeId,
                                            expectedVersion: activeDay.version,
                                          });
                                        }}
                                      />
                                      {showLeg &&
                                      leg &&
                                      nextPlace &&
                                      hasCoordinates(place) &&
                                      hasCoordinates(nextPlace) ? (
                                        <li className="list-none">
                                          <RouteLegConnector
                                            from={place}
                                            to={nextPlace}
                                            leg={leg}
                                            mode={transportMode}
                                          />
                                        </li>
                                      ) : null}
                                    </Fragment>
                                  );
                                })}
                              </ol>
                            </SortableContext>
                          </DndContext>

                          {activeDay.places.length > PLACES_PER_PAGE ? (
                            <div
                              data-testid="places-pagination"
                              className="flex flex-wrap items-center justify-between gap-2 border-t border-black/8 pt-3 text-xs text-ink-secondary"
                            >
                              <span className="font-mono tabular-nums">
                                {showAllPlaces
                                  ? `Đang hiển thị tất cả ${activeDay.places.length} điểm`
                                  : `Hiển thị ${placesOffset + 1}–${Math.min(
                                      placesOffset + PLACES_PER_PAGE,
                                      activeDay.places.length,
                                    )} / ${activeDay.places.length} điểm`}
                              </span>
                              <div className="flex items-center gap-1">
                                {!showAllPlaces ? (
                                  <>
                                    <button
                                      type="button"
                                      disabled={safePlacesPage <= 1}
                                      onClick={() =>
                                        setPlacesPage((current) =>
                                          Math.max(1, current - 1),
                                        )
                                      }
                                      aria-label="Trang điểm dừng trước"
                                      className="inline-flex items-center gap-1 rounded-lg px-2 py-1 text-xs font-medium text-ink-secondary transition-colors hover:bg-black/5 hover:text-ink disabled:opacity-40"
                                    >
                                      <ChevronLeft
                                        className="size-3.5"
                                        strokeWidth={1.75}
                                        aria-hidden="true"
                                      />
                                      <span>Trước</span>
                                    </button>
                                    <span className="font-mono text-[11px] text-ink-muted tabular-nums">
                                      {safePlacesPage}/{totalPlacesPages}
                                    </span>
                                    <button
                                      type="button"
                                      disabled={
                                        safePlacesPage >= totalPlacesPages
                                      }
                                      onClick={() =>
                                        setPlacesPage((current) =>
                                          Math.min(
                                            totalPlacesPages,
                                            current + 1,
                                          ),
                                        )
                                      }
                                      aria-label="Trang điểm dừng sau"
                                      className="inline-flex items-center gap-1 rounded-lg px-2 py-1 text-xs font-medium text-ink-secondary transition-colors hover:bg-black/5 hover:text-ink disabled:opacity-40"
                                    >
                                      <span>Sau</span>
                                      <ChevronRight
                                        className="size-3.5"
                                        strokeWidth={1.75}
                                        aria-hidden="true"
                                      />
                                    </button>
                                  </>
                                ) : null}
                                <button
                                  type="button"
                                  onClick={() =>
                                    setShowAllPlaces((prev) => !prev)
                                  }
                                  className="rounded-lg px-2.5 py-1 text-xs font-medium text-accent transition-colors hover:bg-accent-soft hover:text-accent-hover"
                                >
                                  {showAllPlaces
                                    ? 'Thu gọn theo trang'
                                    : 'Xem tất cả'}
                                </button>
                              </div>
                            </div>
                          ) : null}
                        </>
                      )}
                    </div>
                  </section>

                  <aside
                    className={`min-w-0 lg:sticky lg:top-20 lg:self-start ${
                      mobileItineraryView === 'list' ? 'hidden lg:block' : ''
                    }`}
                  >
                    <div className="relative h-[calc(100dvh-14rem)] min-h-[420px] lg:h-[calc(100dvh-7.5rem)] lg:min-h-[540px]">
                      <div
                        role="group"
                        aria-label="Phạm vi bản đồ"
                        className="tb-popover absolute end-3 top-3 z-10 inline-flex rounded-xl bg-surface/95 p-1 text-xs backdrop-blur-xs"
                      >
                        <button
                          type="button"
                          aria-pressed={mapScope === 'day'}
                          onClick={() => setMapScope('day')}
                          className={`rounded-lg px-2.5 py-1 font-medium transition-colors ${
                            mapScope === 'day'
                              ? 'bg-ink text-white'
                              : 'text-ink-secondary hover:text-ink'
                          }`}
                        >
                          Ngày {activeDay.dayNumber}
                        </button>
                        <button
                          type="button"
                          aria-pressed={mapScope === 'trip'}
                          onClick={() => setMapScope('trip')}
                          className={`rounded-lg px-2.5 py-1 font-medium transition-colors ${
                            mapScope === 'trip'
                              ? 'bg-ink text-white'
                              : 'text-ink-secondary hover:text-ink'
                          }`}
                        >
                          Cả chuyến
                        </button>
                      </div>
                      <Suspense fallback={<MapPanelFallback />}>
                        <ItineraryMap
                          stops={mapStops}
                          selectedPlaceId={selectedPlaceId}
                          onSelectPlace={handleSelectPlaceFromMap}
                          connectRoute={mapScope === 'day'}
                          routeGeometry={
                            mapScope === 'day' ? roadRoute?.geometry : null
                          }
                        />
                      </Suspense>
                    </div>
                  </aside>
                </div>

                <div className="pointer-events-none fixed inset-x-0 bottom-[calc(1rem+env(safe-area-inset-bottom))] z-30 flex justify-center px-4 lg:hidden">
                  <div
                    role="group"
                    aria-label="Chuyển chế độ xem trên di động"
                    data-testid="mobile-itinerary-view-toggle"
                    className="tb-popover pointer-events-auto inline-flex items-center gap-1 rounded-full bg-surface/95 p-1 backdrop-blur-xs"
                  >
                    <button
                      type="button"
                      aria-pressed={mobileItineraryView === 'list'}
                      onClick={() => setMobileItineraryView('list')}
                      className={`inline-flex items-center gap-1.5 rounded-full px-3.5 py-2 text-xs font-medium transition-colors ${
                        mobileItineraryView === 'list'
                          ? 'bg-ink text-white'
                          : 'text-ink-secondary hover:text-ink'
                      }`}
                    >
                      <List
                        className="size-3.5 shrink-0"
                        strokeWidth={1.75}
                        aria-hidden="true"
                      />
                      <span>Lịch trình</span>
                    </button>
                    <button
                      type="button"
                      aria-pressed={mobileItineraryView === 'map'}
                      onClick={() => setMobileItineraryView('map')}
                      className={`inline-flex items-center gap-1.5 rounded-full px-3.5 py-2 text-xs font-medium transition-colors ${
                        mobileItineraryView === 'map'
                          ? 'bg-ink text-white'
                          : 'text-ink-secondary hover:text-ink'
                      }`}
                    >
                      <MapIcon
                        className="size-3.5 shrink-0"
                        strokeWidth={1.75}
                        aria-hidden="true"
                      />
                      <span>Bản đồ</span>
                    </button>
                  </div>
                </div>
              </>
            ) : activeTab === 'bookings' ? (
              <Suspense fallback={<TabPanelFallback />}>
                <BookingsTab
                  trip={trip}
                  highlightedBookingId={highlightedBookingId}
                />
              </Suspense>
            ) : activeTab === 'photos' ? (
              <Suspense fallback={<TabPanelFallback />}>
                <PhotosTab trip={trip} />
              </Suspense>
            ) : activeTab === 'checklist' ? (
              <Suspense fallback={<TabPanelFallback />}>
                <ChecklistTab trip={trip} />
              </Suspense>
            ) : activeTab === 'expenses' ? (
              <Suspense fallback={<TabPanelFallback />}>
                <ExpensesTab trip={trip} />
              </Suspense>
            ) : activeTab === 'members' ? (
              <Suspense fallback={<TabPanelFallback />}>
                <MembersTab trip={trip} />
              </Suspense>
            ) : (
              <section className="rounded-2xl border border-dashed border-black/12 bg-surface p-8 text-center">
                <p className="text-sm font-medium text-ink">
                  Phân mục này sẽ được hoàn thiện ở MR tiếp theo
                </p>
                <p className="mt-1 text-xs text-ink-muted">
                  Chuyển về tab Lịch trình & Bản đồ để tiếp tục lên kế hoạch địa
                  điểm.
                </p>
              </section>
            )}

            {activeDay ? (
              <RouteOptimizeModal
                key={`${activeDay.id}-${activeDay.version}-${optimizeModalOpen ? 'open' : 'closed'}`}
                open={optimizeModalOpen}
                dayNumber={activeDay.dayNumber}
                places={activeDay.places}
                mode={transportMode}
                isProposalMode={canProposeItinerary}
                applying={
                  reorderMutation.isPending || createProposalMutation.isPending
                }
                onClose={() => setOptimizeModalOpen(false)}
                onApply={(placeIds) => {
                  setOptimizeModalOpen(false);
                  if (canProposeItinerary) {
                    createProposalMutation.mutate({
                      dayId: activeDay.id,
                      action: 'places_reordered',
                      payload: { placeIds },
                      baseVersion: activeDay.version,
                    });
                    return;
                  }
                  reorderMutation.mutate(
                    {
                      dayId: activeDay.id,
                      placeIds,
                      expectedVersion: activeDay.version,
                    },
                    {
                      onSuccess: () => {
                        toast.success(
                          `Đã tối ưu lộ trình Ngày ${activeDay.dayNumber}.`,
                        );
                      },
                    },
                  );
                }}
              />
            ) : null}

            <EditTripModal
              key={`${trip.id}-${trip.version}-${editModalOpen ? 'open' : 'closed'}`}
              trip={trip}
              open={editModalOpen}
              onClose={() => setEditModalOpen(false)}
              isSubmitting={updateTripMutation.isPending}
              isDeleting={deleteTripMutation.isPending}
              onSubmit={async (payload) => {
                await updateTripMutation.mutateAsync(payload);
              }}
              onDelete={() => {
                deleteTripMutation.mutate(trip.version);
              }}
            />
          </>
        )}
      </div>
    </AppShell>
  );
};
