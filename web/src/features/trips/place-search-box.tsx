import {
  AlertCircle,
  Clock,
  Loader2,
  MapPin,
  Plus,
  Search,
  X,
} from 'lucide-react';
import { useEffect, useRef, useState, type FormEvent } from 'react';
import { ApiClientError } from '../../lib/api-client';
import { validatePlaceTimeRange } from '../../lib/itinerary-time';
import type {
  AddTripPlaceInput,
  PlaceActivity,
  PlaceAutocompleteSuggestion,
  PlaceDetailsResponse,
  PlaceLocationBias,
} from '../../types/api';
import {
  PLACE_ACTIVITY_OPTIONS,
  autocompletePlacesApi,
  fetchPlaceDetailsApi,
} from './places-api';

const createSessionToken = (): string =>
  typeof crypto !== 'undefined' && 'randomUUID' in crypto
    ? crypto.randomUUID()
    : '00000000-0000-4000-8000-000000000000';

const placesErrorMessage = (error: unknown): string => {
  if (!(error instanceof ApiClientError)) {
    return 'Không thể tìm kiếm địa điểm lúc này.';
  }
  switch (error.code) {
    case 'GOOGLE_QUOTA_EXCEEDED':
      return 'Đã chạm hạn mức tìm kiếm Google hôm nay. Bạn vẫn có thể thêm địa điểm thủ công.';
    case 'GOOGLE_PLACES_UNAVAILABLE':
      return 'Dịch vụ tìm kiếm Google tạm thời không khả dụng. Hãy dùng chế độ thêm thủ công.';
    case 'PLACE_SEARCH_RATE_LIMITED':
      return 'Tìm kiếm quá nhanh. Vui lòng đợi vài giây rồi thử lại.';
    case 'ITINERARY_VERSION_CONFLICT':
      return 'Lịch trình vừa thay đổi. Hãy tải lại bản mới nhất rồi thử thêm lại.';
    default:
      return error.message;
  }
};

export const PlaceSearchBox = ({
  dayVersion,
  locationBias,
  disabled,
  isAdding,
  onAddPlace,
}: {
  dayVersion: number;
  locationBias?: PlaceLocationBias;
  disabled?: boolean;
  isAdding: boolean;
  onAddPlace: (input: AddTripPlaceInput) => Promise<void>;
}) => {
  const [query, setQuery] = useState('');
  const [suggestions, setSuggestions] = useState<PlaceAutocompleteSuggestion[]>(
    [],
  );
  const [searching, setSearching] = useState(false);
  const [selectingId, setSelectingId] = useState<string | null>(null);
  const [searchError, setSearchError] = useState<string | null>(null);
  const [dropdownOpen, setDropdownOpen] = useState(false);
  const [manualOpen, setManualOpen] = useState(false);

  const [pendingPlace, setPendingPlace] = useState<PlaceDetailsResponse | null>(
    null,
  );
  const [pendingStartTime, setPendingStartTime] = useState('');
  const [pendingEndTime, setPendingEndTime] = useState('');
  const [pendingActivity, setPendingActivity] = useState<PlaceActivity | ''>(
    '',
  );
  const [pendingNote, setPendingNote] = useState('');
  const [pendingSubmitError, setPendingSubmitError] = useState<string | null>(
    null,
  );

  const [manualName, setManualName] = useState('');
  const [manualAddress, setManualAddress] = useState('');
  const [manualLat, setManualLat] = useState('');
  const [manualLng, setManualLng] = useState('');
  const [manualStartTime, setManualStartTime] = useState('');
  const [manualEndTime, setManualEndTime] = useState('');
  const [manualActivity, setManualActivity] = useState<PlaceActivity | ''>('');
  const [manualNote, setManualNote] = useState('');
  const [manualError, setManualError] = useState<string | null>(null);

  const sessionTokenRef = useRef<string>(createSessionToken());
  const containerRef = useRef<HTMLDivElement | null>(null);

  useEffect(() => {
    const handleOutside = (event: MouseEvent) => {
      if (
        containerRef.current &&
        !containerRef.current.contains(event.target as Node)
      ) {
        setDropdownOpen(false);
      }
    };
    document.addEventListener('mousedown', handleOutside);
    return () => document.removeEventListener('mousedown', handleOutside);
  }, []);

  useEffect(() => {
    const trimmed = query.trim();
    if (trimmed.length < 2) {
      setSuggestions([]);
      setSearchError(null);
      setSearching(false);
      return;
    }

    let cancelled = false;
    const timer = window.setTimeout(() => {
      setSearching(true);
      setSearchError(null);
      void autocompletePlacesApi({
        input: trimmed,
        sessionToken: sessionTokenRef.current,
        locationBias,
      })
        .then((response) => {
          if (cancelled) {
            return;
          }
          setSuggestions(response.suggestions);
          setDropdownOpen(true);
        })
        .catch((error: unknown) => {
          if (cancelled) {
            return;
          }
          setSuggestions([]);
          setSearchError(placesErrorMessage(error));
          setDropdownOpen(true);
        })
        .finally(() => {
          if (!cancelled) {
            setSearching(false);
          }
        });
    }, 350);

    return () => {
      cancelled = true;
      window.clearTimeout(timer);
    };
  }, [query, locationBias]);

  const pendingTimeError = validatePlaceTimeRange(
    pendingStartTime,
    pendingEndTime,
  );
  const manualTimeError = validatePlaceTimeRange(
    manualStartTime,
    manualEndTime,
  );

  const clearPendingPlace = () => {
    setPendingPlace(null);
    setPendingStartTime('');
    setPendingEndTime('');
    setPendingActivity('');
    setPendingNote('');
    setPendingSubmitError(null);
  };

  const handleSelectSuggestion = async (
    suggestion: PlaceAutocompleteSuggestion,
  ) => {
    setSelectingId(suggestion.providerPlaceId);
    setSearchError(null);
    setPendingSubmitError(null);
    try {
      const details = await fetchPlaceDetailsApi({
        providerPlaceId: suggestion.providerPlaceId,
        sessionToken: sessionTokenRef.current,
      });
      sessionTokenRef.current = createSessionToken();

      setPendingPlace(details);
      setPendingStartTime('');
      setPendingEndTime('');
      setPendingActivity('');
      setPendingNote('');
      setManualOpen(false);
      setQuery('');
      setSuggestions([]);
      setDropdownOpen(false);
    } catch (error) {
      setSearchError(placesErrorMessage(error));
    } finally {
      setSelectingId(null);
    }
  };

  const handleConfirmPendingPlace = async (event: FormEvent) => {
    event.preventDefault();
    if (!pendingPlace) {
      return;
    }
    setPendingSubmitError(null);

    if (pendingTimeError) {
      setPendingSubmitError(pendingTimeError);
      return;
    }

    try {
      await onAddPlace({
        name: pendingPlace.name,
        provider: 'google',
        providerPlaceId: pendingPlace.providerPlaceId,
        ...(pendingPlace.address ? { address: pendingPlace.address } : {}),
        ...(typeof pendingPlace.latitude === 'number'
          ? { latitude: pendingPlace.latitude }
          : {}),
        ...(typeof pendingPlace.longitude === 'number'
          ? { longitude: pendingPlace.longitude }
          : {}),
        ...(pendingPlace.photo ? { photo: pendingPlace.photo } : {}),
        ...(pendingStartTime ? { startTime: pendingStartTime } : {}),
        ...(pendingEndTime ? { endTime: pendingEndTime } : {}),
        ...(pendingActivity ? { activity: pendingActivity } : {}),
        ...(pendingNote.trim() ? { note: pendingNote.trim() } : {}),
        expectedVersion: dayVersion,
      });

      clearPendingPlace();
    } catch (error) {
      if (error instanceof ApiClientError) {
        setPendingSubmitError(error.message);
      } else {
        setPendingSubmitError('Không thể thêm địa điểm. Vui lòng thử lại.');
      }
    }
  };

  const handleManualSubmit = async (event: FormEvent) => {
    event.preventDefault();
    setManualError(null);

    const name = manualName.trim();
    if (!name) {
      setManualError('Vui lòng nhập tên địa điểm.');
      return;
    }

    if (manualTimeError) {
      setManualError(manualTimeError);
      return;
    }

    const latValue = manualLat.trim() ? Number(manualLat.trim()) : undefined;
    const lngValue = manualLng.trim() ? Number(manualLng.trim()) : undefined;
    if (
      (latValue !== undefined &&
        (!Number.isFinite(latValue) || latValue < -90 || latValue > 90)) ||
      (lngValue !== undefined &&
        (!Number.isFinite(lngValue) || lngValue < -180 || lngValue > 180))
    ) {
      setManualError('Toạ độ vĩ độ/kinh độ chưa hợp lệ.');
      return;
    }

    try {
      await onAddPlace({
        name,
        provider: 'manual',
        ...(manualAddress.trim() ? { address: manualAddress.trim() } : {}),
        ...(latValue !== undefined ? { latitude: latValue } : {}),
        ...(lngValue !== undefined ? { longitude: lngValue } : {}),
        ...(manualStartTime ? { startTime: manualStartTime } : {}),
        ...(manualEndTime ? { endTime: manualEndTime } : {}),
        ...(manualActivity ? { activity: manualActivity } : {}),
        ...(manualNote.trim() ? { note: manualNote.trim() } : {}),
        expectedVersion: dayVersion,
      });

      setManualName('');
      setManualAddress('');
      setManualLat('');
      setManualLng('');
      setManualStartTime('');
      setManualEndTime('');
      setManualActivity('');
      setManualNote('');
      setManualOpen(false);
    } catch (error) {
      if (error instanceof ApiClientError) {
        setManualError(placesErrorMessage(error));
      } else {
        setManualError('Không thể thêm địa điểm. Vui lòng thử lại.');
      }
    }
  };

  if (disabled) {
    return null;
  }

  return (
    <div ref={containerRef} className="space-y-3">
      <div className="flex flex-col gap-2 sm:flex-row">
        <div className="relative min-w-0 flex-1">
          <Search
            className="pointer-events-none absolute start-3.5 top-1/2 size-4 -translate-y-1/2 text-ink-muted"
            strokeWidth={1.6}
            aria-hidden="true"
          />
          <input
            type="text"
            value={query}
            onFocus={() => {
              if (suggestions.length > 0 || searchError) {
                setDropdownOpen(true);
              }
            }}
            onChange={(event) => setQuery(event.target.value)}
            placeholder="Tìm địa điểm để thêm vào ngày này (Google Places)"
            aria-label="Tìm địa điểm"
            className="w-full rounded-lg border border-black/15 bg-surface py-2.5 ps-10 pe-9 text-base text-ink placeholder:text-ink-muted focus:border-accent focus:outline-none focus:ring-2 focus:ring-accent/20 sm:text-sm"
          />
          {searching || selectingId ? (
            <Loader2
              className="absolute end-3 top-1/2 size-4 -translate-y-1/2 animate-spin text-ink-muted"
              strokeWidth={1.75}
              aria-hidden="true"
            />
          ) : query ? (
            <button
              type="button"
              aria-label="Xoá từ khoá"
              onClick={() => {
                setQuery('');
                setSuggestions([]);
                setSearchError(null);
              }}
              className="absolute end-2.5 top-1/2 -translate-y-1/2 rounded p-0.5 text-ink-muted hover:text-ink"
            >
              <X
                className="size-3.5 shrink-0"
                strokeWidth={1.6}
                aria-hidden="true"
              />
            </button>
          ) : null}

          {dropdownOpen && (suggestions.length > 0 || searchError) ? (
            <div className="tb-popover absolute inset-x-0 z-30 mt-1.5 max-h-80 overflow-y-auto overscroll-contain rounded-xl">
              {searchError ? (
                <div className="flex items-start gap-2 px-3.5 py-3 text-xs leading-normal text-pretty text-danger">
                  <AlertCircle
                    className="mt-0.5 size-3.5 shrink-0"
                    strokeWidth={1.75}
                    aria-hidden="true"
                  />
                  <span>{searchError}</span>
                </div>
              ) : (
                <>
                  <ul role="listbox" className="divide-y divide-black/6">
                    {suggestions.map((item) => {
                      const busy = selectingId === item.providerPlaceId;
                      return (
                        <li key={item.providerPlaceId}>
                          <button
                            type="button"
                            disabled={Boolean(selectingId) || isAdding}
                            onClick={() => void handleSelectSuggestion(item)}
                            className="flex w-full items-start gap-2.5 px-3.5 py-2.5 text-start transition-colors hover:bg-paper disabled:opacity-60"
                          >
                            <MapPin
                              className="mt-0.5 size-4 shrink-0 text-accent"
                              strokeWidth={1.6}
                              aria-hidden="true"
                            />
                            <div className="min-w-0 flex-1">
                              <p className="truncate text-sm font-medium text-ink">
                                {item.mainText}
                              </p>
                              {item.secondaryText ? (
                                <p className="truncate text-xs text-ink-muted">
                                  {item.secondaryText}
                                </p>
                              ) : null}
                            </div>
                            <span className="shrink-0 text-xs font-medium text-accent">
                              {busy ? 'Đang tải' : 'Chọn'}
                            </span>
                          </button>
                        </li>
                      );
                    })}
                  </ul>
                  <div className="border-t border-black/6 bg-paper px-3.5 py-1.5 text-end text-[11px] text-ink-muted">
                    Powered by Google
                  </div>
                </>
              )}
            </div>
          ) : null}
        </div>

        <button
          type="button"
          onClick={() => {
            clearPendingPlace();
            setManualOpen((prev) => !prev);
          }}
          className="inline-flex shrink-0 items-center justify-center gap-1.5 rounded-lg border border-black/12 bg-surface py-2.5 ps-3 pe-3.5 text-sm font-medium text-ink transition-colors hover:bg-subtle"
        >
          <Plus
            className="size-4 shrink-0 text-ink-secondary"
            strokeWidth={1.75}
            absoluteStrokeWidth
            aria-hidden="true"
          />
          <span>Thêm thủ công</span>
        </button>
      </div>

      {pendingPlace ? (
        <form
          onSubmit={handleConfirmPendingPlace}
          data-testid="place-staging-panel"
          className="space-y-3 rounded-xl border border-accent/25 bg-accent-soft/50 p-4"
        >
          <div className="flex items-start justify-between gap-2">
            <div className="min-w-0">
              <p className="flex items-center gap-1.5 text-sm font-semibold text-ink">
                <MapPin
                  className="size-4 shrink-0 text-accent"
                  strokeWidth={1.75}
                  aria-hidden="true"
                />
                <span className="truncate">{pendingPlace.name}</span>
              </p>
              {pendingPlace.address ? (
                <p className="mt-0.5 truncate text-xs text-ink-secondary">
                  {pendingPlace.address}
                </p>
              ) : null}
            </div>
            <button
              type="button"
              onClick={clearPendingPlace}
              aria-label="Huỷ chọn địa điểm"
              className="shrink-0 rounded p-1 text-ink-muted hover:bg-black/5 hover:text-ink"
            >
              <X
                className="size-4 shrink-0"
                strokeWidth={1.6}
                aria-hidden="true"
              />
            </button>
          </div>

          {pendingTimeError || pendingSubmitError ? (
            <div
              role="alert"
              className="rounded-lg border border-danger/20 bg-danger-soft px-3 py-2 text-xs text-danger"
            >
              {pendingTimeError ?? pendingSubmitError}
            </div>
          ) : null}

          <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
            <label className="space-y-1">
              <span className="flex items-center gap-1 text-xs font-medium text-ink-secondary">
                <Clock
                  className="size-3.5 shrink-0 text-ink-muted"
                  strokeWidth={1.6}
                  aria-hidden="true"
                />
                Giờ bắt đầu (tuỳ chọn)
              </span>
              <input
                type="time"
                value={pendingStartTime}
                onChange={(event) => {
                  setPendingStartTime(event.target.value);
                  setPendingSubmitError(null);
                }}
                aria-label="Giờ bắt đầu"
                className="w-full rounded-lg border border-black/15 bg-surface px-3 py-2 font-mono text-base text-ink tabular-nums focus:border-accent focus:outline-none sm:text-xs"
              />
            </label>

            <label className="space-y-1">
              <span className="flex items-center gap-1 text-xs font-medium text-ink-secondary">
                <Clock
                  className="size-3.5 shrink-0 text-ink-muted"
                  strokeWidth={1.6}
                  aria-hidden="true"
                />
                Giờ kết thúc (tuỳ chọn)
              </span>
              <input
                type="time"
                value={pendingEndTime}
                onChange={(event) => {
                  setPendingEndTime(event.target.value);
                  setPendingSubmitError(null);
                }}
                aria-label="Giờ kết thúc"
                className="w-full rounded-lg border border-black/15 bg-surface px-3 py-2 font-mono text-base text-ink tabular-nums focus:border-accent focus:outline-none sm:text-xs"
              />
            </label>
          </div>

          <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
            <select
              value={pendingActivity}
              onChange={(event) =>
                setPendingActivity(event.target.value as PlaceActivity | '')
              }
              aria-label="Loại hoạt động"
              className="rounded-lg border border-black/15 bg-surface px-3 py-2 text-base text-ink focus:border-accent focus:outline-none sm:text-xs"
            >
              <option value="">Chọn hoạt động (tuỳ chọn)</option>
              {PLACE_ACTIVITY_OPTIONS.map((opt) => (
                <option key={opt.value} value={opt.value}>
                  {opt.label}
                </option>
              ))}
            </select>

            <input
              type="text"
              maxLength={2000}
              value={pendingNote}
              onChange={(event) => setPendingNote(event.target.value)}
              placeholder="Ghi chú ngắn (tuỳ chọn)"
              aria-label="Ghi chú địa điểm"
              className="rounded-lg border border-black/15 bg-surface px-3 py-2 text-base text-ink placeholder:text-ink-muted focus:border-accent focus:outline-none sm:text-xs"
            />
          </div>

          <div className="flex flex-wrap items-center justify-between gap-2 pt-0.5">
            <p className="max-w-[46ch] text-[11px] leading-normal text-pretty text-ink-muted">
              Nếu nhập giờ bắt đầu, địa điểm sẽ tự động được chèn đúng thứ tự
              thời gian trong ngày.
            </p>
            <div className="flex items-center gap-2">
              <button
                type="button"
                onClick={clearPendingPlace}
                className="rounded-lg border border-black/12 bg-surface px-3 py-2 text-xs font-medium text-ink transition-colors hover:bg-paper"
              >
                Huỷ
              </button>
              <button
                type="submit"
                disabled={isAdding || Boolean(pendingTimeError)}
                className="rounded-lg bg-accent px-4 py-2 text-xs font-medium text-white transition-colors hover:bg-accent-hover disabled:opacity-60"
              >
                {isAdding ? 'Đang lưu' : 'Thêm vào lịch trình'}
              </button>
            </div>
          </div>
        </form>
      ) : null}

      {manualOpen ? (
        <form
          onSubmit={handleManualSubmit}
          className="space-y-3 rounded-xl border border-black/10 bg-paper p-4"
        >
          <div className="flex items-center justify-between">
            <p className="text-sm font-medium text-ink">
              Thêm địa điểm thủ công
            </p>
            <button
              type="button"
              onClick={() => setManualOpen(false)}
              className="text-xs text-ink-muted hover:text-ink"
            >
              Đóng
            </button>
          </div>

          {manualTimeError || manualError ? (
            <div
              role="alert"
              className="rounded-lg border border-danger/20 bg-danger-soft px-3 py-2 text-xs text-danger"
            >
              {manualTimeError ?? manualError}
            </div>
          ) : null}

          <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
            <input
              type="text"
              required
              maxLength={200}
              value={manualName}
              onChange={(event) => setManualName(event.target.value)}
              placeholder="Tên địa điểm"
              aria-label="Tên địa điểm thủ công"
              className="rounded-lg border border-black/15 bg-surface px-3 py-2 text-base text-ink placeholder:text-ink-muted focus:border-accent focus:outline-none sm:text-sm"
            />
            <input
              type="text"
              value={manualAddress}
              onChange={(event) => setManualAddress(event.target.value)}
              placeholder="Địa chỉ (tuỳ chọn)"
              aria-label="Địa chỉ thủ công"
              className="rounded-lg border border-black/15 bg-surface px-3 py-2 text-base text-ink placeholder:text-ink-muted focus:border-accent focus:outline-none sm:text-sm"
            />
          </div>

          <div className="grid grid-cols-2 gap-3 sm:grid-cols-4">
            <input
              type="time"
              value={manualStartTime}
              onChange={(event) => setManualStartTime(event.target.value)}
              aria-label="Giờ bắt đầu"
              className="rounded-lg border border-black/15 bg-surface px-3 py-2 font-mono text-base text-ink tabular-nums focus:border-accent focus:outline-none sm:text-xs"
            />
            <input
              type="time"
              value={manualEndTime}
              onChange={(event) => setManualEndTime(event.target.value)}
              aria-label="Giờ kết thúc"
              className="rounded-lg border border-black/15 bg-surface px-3 py-2 font-mono text-base text-ink tabular-nums focus:border-accent focus:outline-none sm:text-xs"
            />
            <select
              value={manualActivity}
              onChange={(event) =>
                setManualActivity(event.target.value as PlaceActivity | '')
              }
              aria-label="Loại hoạt động"
              className="col-span-2 rounded-lg border border-black/15 bg-surface px-3 py-2 text-base text-ink focus:border-accent focus:outline-none sm:text-xs"
            >
              <option value="">Chọn hoạt động (tuỳ chọn)</option>
              {PLACE_ACTIVITY_OPTIONS.map((opt) => (
                <option key={opt.value} value={opt.value}>
                  {opt.label}
                </option>
              ))}
            </select>
          </div>

          <div className="grid grid-cols-1 gap-3 sm:grid-cols-3">
            <input
              type="text"
              value={manualLat}
              onChange={(event) => setManualLat(event.target.value)}
              placeholder="Vĩ độ (vd: 11.9404)"
              aria-label="Vĩ độ"
              className="rounded-lg border border-black/15 bg-surface px-3 py-2 font-mono text-base text-ink tabular-nums placeholder:text-ink-muted focus:border-accent focus:outline-none sm:text-xs"
            />
            <input
              type="text"
              value={manualLng}
              onChange={(event) => setManualLng(event.target.value)}
              placeholder="Kinh độ (vd: 108.4583)"
              aria-label="Kinh độ"
              className="rounded-lg border border-black/15 bg-surface px-3 py-2 font-mono text-base text-ink tabular-nums placeholder:text-ink-muted focus:border-accent focus:outline-none sm:text-xs"
            />
            <input
              type="text"
              value={manualNote}
              onChange={(event) => setManualNote(event.target.value)}
              placeholder="Ghi chú ngắn"
              aria-label="Ghi chú địa điểm"
              className="rounded-lg border border-black/15 bg-surface px-3 py-2 text-base text-ink placeholder:text-ink-muted focus:border-accent focus:outline-none sm:text-xs"
            />
          </div>

          <div className="flex justify-end">
            <button
              type="submit"
              disabled={isAdding || Boolean(manualTimeError)}
              className="rounded-lg bg-accent px-4 py-2 text-xs font-medium text-white transition-colors hover:bg-accent-hover disabled:opacity-60"
            >
              {isAdding ? 'Đang lưu' : 'Thêm vào lịch trình'}
            </button>
          </div>
        </form>
      ) : null}
    </div>
  );
};
