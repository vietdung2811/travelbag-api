import { AlertCircle, Loader2, MapPin, Plus, Search, X } from 'lucide-react';
import { useEffect, useRef, useState, type FormEvent } from 'react';
import { ApiClientError } from '../../lib/api-client';
import type {
  AddTripPlaceInput,
  PlaceActivity,
  PlaceAutocompleteSuggestion,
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

  const handleSelectSuggestion = async (
    suggestion: PlaceAutocompleteSuggestion,
  ) => {
    setSelectingId(suggestion.providerPlaceId);
    setSearchError(null);
    try {
      const details = await fetchPlaceDetailsApi({
        providerPlaceId: suggestion.providerPlaceId,
        sessionToken: sessionTokenRef.current,
      });
      sessionTokenRef.current = createSessionToken();

      await onAddPlace({
        name: details.name,
        provider: 'google',
        providerPlaceId: details.providerPlaceId,
        ...(details.address ? { address: details.address } : {}),
        ...(typeof details.latitude === 'number'
          ? { latitude: details.latitude }
          : {}),
        ...(typeof details.longitude === 'number'
          ? { longitude: details.longitude }
          : {}),
        ...(details.photo ? { photo: details.photo } : {}),
        expectedVersion: dayVersion,
      });

      setQuery('');
      setSuggestions([]);
      setDropdownOpen(false);
    } catch (error) {
      setSearchError(placesErrorMessage(error));
    } finally {
      setSelectingId(null);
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
        setManualError(error.message);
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
        <div className="relative flex-1">
          <Search
            className="pointer-events-none absolute top-1/2 left-3.5 h-4 w-4 -translate-y-1/2 text-[#78716C]"
            strokeWidth={1.6}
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
            className="w-full rounded-lg border border-black/12 bg-white py-2.5 pr-9 pl-10 text-sm text-[#1A1917] placeholder:text-[#78716C] focus:border-[#C2410C] focus:outline-none focus:ring-2 focus:ring-[#C2410C]/20"
          />
          {searching || selectingId ? (
            <Loader2
              className="absolute top-1/2 right-3 h-4 w-4 -translate-y-1/2 animate-spin text-[#78716C]"
              strokeWidth={1.7}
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
              className="absolute top-1/2 right-2.5 -translate-y-1/2 rounded p-0.5 text-[#78716C] hover:text-[#1A1917]"
            >
              <X className="h-3.5 w-3.5" strokeWidth={1.6} />
            </button>
          ) : null}

          {dropdownOpen && (suggestions.length > 0 || searchError) ? (
            <div className="absolute right-0 left-0 z-30 mt-1.5 overflow-hidden rounded-xl border border-black/10 bg-white shadow-md">
              {searchError ? (
                <div className="flex items-start gap-2 px-3.5 py-3 text-xs text-[#B91C1C]">
                  <AlertCircle
                    className="mt-0.5 h-3.5 w-3.5 shrink-0"
                    strokeWidth={1.6}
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
                            className="flex w-full items-start gap-2.5 px-3.5 py-2.5 text-left transition-colors hover:bg-[#F7F6F2] disabled:opacity-60"
                          >
                            <MapPin
                              className="mt-0.5 h-4 w-4 shrink-0 text-[#C2410C]"
                              strokeWidth={1.6}
                            />
                            <div className="min-w-0 flex-1">
                              <p className="truncate text-sm font-medium text-[#1A1917]">
                                {item.mainText}
                              </p>
                              {item.secondaryText ? (
                                <p className="truncate text-xs text-[#78716C]">
                                  {item.secondaryText}
                                </p>
                              ) : null}
                            </div>
                            <span className="shrink-0 text-xs font-medium text-[#C2410C]">
                              {busy ? 'Đang thêm' : 'Thêm'}
                            </span>
                          </button>
                        </li>
                      );
                    })}
                  </ul>
                  <div className="border-t border-black/6 bg-[#F7F6F2] px-3.5 py-1.5 text-right text-[11px] text-[#78716C]">
                    Powered by Google
                  </div>
                </>
              )}
            </div>
          ) : null}
        </div>

        <button
          type="button"
          onClick={() => setManualOpen((prev) => !prev)}
          className="inline-flex shrink-0 items-center justify-center gap-1.5 rounded-lg border border-black/12 bg-white px-3.5 py-2.5 text-sm font-medium text-[#1A1917] transition-colors hover:bg-[#EFEDE6]"
        >
          <Plus className="h-4 w-4 text-[#57534E]" strokeWidth={1.7} />
          <span>Thêm thủ công</span>
        </button>
      </div>

      {manualOpen ? (
        <form
          onSubmit={handleManualSubmit}
          className="space-y-3 rounded-xl border border-black/10 bg-[#F7F6F2] p-4"
        >
          <div className="flex items-center justify-between">
            <p className="text-sm font-medium text-[#1A1917]">
              Thêm địa điểm thủ công
            </p>
            <button
              type="button"
              onClick={() => setManualOpen(false)}
              className="text-xs text-[#78716C] hover:text-[#1A1917]"
            >
              Đóng
            </button>
          </div>

          {manualError ? (
            <div
              role="alert"
              className="rounded-lg border border-[#B91C1C]/20 bg-[#FEF2F2] px-3 py-2 text-xs text-[#B91C1C]"
            >
              {manualError}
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
              className="rounded-lg border border-black/12 bg-white px-3 py-2 text-sm text-[#1A1917] focus:border-[#C2410C] focus:outline-none"
            />
            <input
              type="text"
              value={manualAddress}
              onChange={(event) => setManualAddress(event.target.value)}
              placeholder="Địa chỉ (tuỳ chọn)"
              aria-label="Địa chỉ thủ công"
              className="rounded-lg border border-black/12 bg-white px-3 py-2 text-sm text-[#1A1917] focus:border-[#C2410C] focus:outline-none"
            />
          </div>

          <div className="grid grid-cols-2 gap-3 sm:grid-cols-4">
            <input
              type="time"
              value={manualStartTime}
              onChange={(event) => setManualStartTime(event.target.value)}
              aria-label="Giờ bắt đầu"
              className="rounded-lg border border-black/12 bg-white px-3 py-2 font-mono text-xs text-[#1A1917] focus:border-[#C2410C] focus:outline-none"
            />
            <input
              type="time"
              value={manualEndTime}
              onChange={(event) => setManualEndTime(event.target.value)}
              aria-label="Giờ kết thúc"
              className="rounded-lg border border-black/12 bg-white px-3 py-2 font-mono text-xs text-[#1A1917] focus:border-[#C2410C] focus:outline-none"
            />
            <select
              value={manualActivity}
              onChange={(event) =>
                setManualActivity(event.target.value as PlaceActivity | '')
              }
              aria-label="Loại hoạt động"
              className="col-span-2 rounded-lg border border-black/12 bg-white px-3 py-2 text-xs text-[#1A1917] focus:border-[#C2410C] focus:outline-none"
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
              className="rounded-lg border border-black/12 bg-white px-3 py-2 font-mono text-xs text-[#1A1917] focus:border-[#C2410C] focus:outline-none"
            />
            <input
              type="text"
              value={manualLng}
              onChange={(event) => setManualLng(event.target.value)}
              placeholder="Kinh độ (vd: 108.4583)"
              aria-label="Kinh độ"
              className="rounded-lg border border-black/12 bg-white px-3 py-2 font-mono text-xs text-[#1A1917] focus:border-[#C2410C] focus:outline-none"
            />
            <input
              type="text"
              value={manualNote}
              onChange={(event) => setManualNote(event.target.value)}
              placeholder="Ghi chú ngắn"
              aria-label="Ghi chú địa điểm"
              className="rounded-lg border border-black/12 bg-white px-3 py-2 text-xs text-[#1A1917] focus:border-[#C2410C] focus:outline-none"
            />
          </div>

          <div className="flex justify-end">
            <button
              type="submit"
              disabled={isAdding}
              className="rounded-lg bg-[#C2410C] px-4 py-2 text-xs font-medium text-white transition-colors hover:bg-[#9A3412] disabled:opacity-60"
            >
              {isAdding ? 'Đang lưu' : 'Thêm vào lịch trình'}
            </button>
          </div>
        </form>
      ) : null}
    </div>
  );
};
