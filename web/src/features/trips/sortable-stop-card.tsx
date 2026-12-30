import { useSortable } from '@dnd-kit/sortable';
import { CSS } from '@dnd-kit/utilities';
import {
  AlertTriangle,
  Clock,
  GripVertical,
  MapPin,
  Pencil,
  Trash2,
  X,
} from 'lucide-react';
import { useState, type FormEvent } from 'react';
import { ApiClientError } from '../../lib/api-client';
import { validatePlaceTimeRange } from '../../lib/itinerary-time';
import type { ZoneWeatherReading } from '../../lib/weather-utils';
import type {
  PlaceActivity,
  TripPlace,
  UpdateTripPlaceInput,
} from '../../types/api';
import { StopWeatherChip } from './day-weather-badge';
import { PLACE_ACTIVITY_OPTIONS, placeActivityLabel } from './places-api';

export const SortableStopCard = ({
  place,
  index,
  dayVersion,
  canEdit,
  selected,
  busy,
  timeWarning,
  zoneWeather,
  onSelect,
  onUpdate,
  onDelete,
}: {
  place: TripPlace;
  index: number;
  dayVersion: number;
  canEdit: boolean;
  selected: boolean;
  busy: boolean;
  timeWarning?: string;
  zoneWeather?: ZoneWeatherReading | null;
  onSelect: () => void;
  onUpdate: (placeId: string, input: UpdateTripPlaceInput) => Promise<void>;
  onDelete: (placeId: string) => void;
}) => {
  const {
    attributes,
    listeners,
    setNodeRef,
    transform,
    transition,
    isDragging,
  } = useSortable({ id: place.id, disabled: !canEdit });

  const [editing, setEditing] = useState(false);
  const [name, setName] = useState(place.name ?? '');
  const [startTime, setStartTime] = useState(place.startTime ?? '');
  const [endTime, setEndTime] = useState(place.endTime ?? '');
  const [activity, setActivity] = useState<PlaceActivity | ''>(
    (place.activity as PlaceActivity | null) ?? '',
  );
  const [note, setNote] = useState(place.note ?? '');
  const [saveError, setSaveError] = useState<string | null>(null);

  const style = {
    transform: CSS.Transform.toString(transform),
    transition,
  };

  const openEditor = () => {
    setName(place.name ?? '');
    setStartTime(place.startTime ?? '');
    setEndTime(place.endTime ?? '');
    setActivity((place.activity as PlaceActivity | null) ?? '');
    setNote(place.note ?? '');
    setSaveError(null);
    setEditing(true);
  };

  const timeError = validatePlaceTimeRange(startTime, endTime);

  const handleSave = async (event: FormEvent) => {
    event.preventDefault();
    setSaveError(null);
    if (timeError) {
      return;
    }
    try {
      await onUpdate(place.id, {
        ...(name.trim() ? { name: name.trim() } : {}),
        ...(startTime || place.startTime ? { startTime } : {}),
        ...(endTime || place.endTime ? { endTime } : {}),
        ...(activity ? { activity } : {}),
        note: note.trim(),
        expectedVersion: dayVersion,
      });
      setEditing(false);
    } catch (error) {
      if (error instanceof ApiClientError) {
        setSaveError(error.message);
      } else {
        setSaveError('Không thể lưu thay đổi. Vui lòng thử lại.');
      }
    }
  };

  const activityText = placeActivityLabel(place.activity);
  const hasCoords =
    typeof place.latitude === 'number' && typeof place.longitude === 'number';

  return (
    <li
      ref={setNodeRef}
      style={style}
      data-stop-id={place.id}
      className={`rounded-xl p-3.5 transition-colors ${
        isDragging
          ? 'z-30 border border-accent bg-surface shadow-md'
          : selected
            ? 'border border-accent bg-accent-soft/45'
            : 'tb-card tb-card-interactive hover:border-black/12'
      }`}
    >
      <div className="flex items-start gap-2.5">
        {canEdit ? (
          <button
            type="button"
            aria-label={`Kéo thả đổi vị trí ${place.name ?? 'địa điểm'}`}
            {...attributes}
            {...listeners}
            className="mt-0.5 shrink-0 cursor-grab touch-none rounded p-1 text-ink-muted hover:bg-black/5 hover:text-ink active:cursor-grabbing"
          >
            <GripVertical
              className="size-4 shrink-0"
              strokeWidth={1.6}
              aria-hidden="true"
            />
          </button>
        ) : null}

        <button
          type="button"
          onClick={onSelect}
          className="flex min-w-0 flex-1 items-start gap-3 text-start"
        >
          <span
            className={`flex size-6 shrink-0 items-center justify-center rounded-full font-mono text-xs font-medium tabular-nums ${
              selected
                ? 'bg-ink text-white'
                : 'bg-accent-soft text-accent ring-1 ring-accent/20'
            }`}
          >
            {index + 1}
          </span>

          <div className="min-w-0 flex-1 space-y-1">
            <div className="flex flex-wrap items-center gap-2">
              <p className="truncate text-sm font-medium text-ink">
                {place.name ?? 'Địa điểm chưa đặt tên'}
              </p>
              {activityText ? (
                <span className="shrink-0 rounded bg-subtle px-1.5 py-0.5 text-[11px] font-medium whitespace-nowrap text-ink-secondary">
                  {activityText}
                </span>
              ) : null}
              {!hasCoords ? (
                <span className="text-[11px] text-ink-muted">
                  (chưa có toạ độ)
                </span>
              ) : null}
              {zoneWeather ? <StopWeatherChip reading={zoneWeather} /> : null}
            </div>

            {place.address ? (
              <p className="flex items-center gap-1 text-xs text-ink-muted">
                <MapPin
                  className="size-3 shrink-0"
                  strokeWidth={1.6}
                  aria-hidden="true"
                />
                <span className="truncate">{place.address}</span>
              </p>
            ) : null}

            {place.startTime ? (
              <p
                data-testid="stop-time-badge"
                className="inline-flex items-center gap-1 rounded-md bg-paper px-2 py-0.5 font-mono text-xs font-medium whitespace-nowrap text-ink tabular-nums"
              >
                <Clock
                  className="size-3 shrink-0 text-accent"
                  strokeWidth={1.75}
                  aria-hidden="true"
                />
                <span>
                  {place.startTime}
                  {place.endTime ? ` – ${place.endTime}` : ''}
                </span>
              </p>
            ) : null}

            {timeWarning ? (
              <p
                data-testid="time-warning"
                className="inline-flex items-center gap-1 rounded-md border border-accent/25 bg-accent-soft px-2 py-0.5 text-[11px] font-medium text-accent-hover"
              >
                <AlertTriangle
                  className="size-3 shrink-0"
                  strokeWidth={1.75}
                  aria-hidden="true"
                />
                <span>{timeWarning}</span>
              </p>
            ) : null}

            {place.note ? (
              <p className="max-w-[62ch] text-xs leading-relaxed text-pretty break-words text-ink-secondary">
                {place.note}
              </p>
            ) : null}
          </div>
        </button>

        {canEdit ? (
          <div className="flex shrink-0 items-center gap-1">
            <button
              type="button"
              disabled={busy}
              onClick={openEditor}
              aria-label={`Sửa ${place.name ?? 'địa điểm'}`}
              className="rounded-md p-1.5 text-ink-muted transition-colors hover:bg-black/5 hover:text-ink disabled:opacity-50"
            >
              <Pencil
                className="size-3.5 shrink-0"
                strokeWidth={1.6}
                aria-hidden="true"
              />
            </button>
            <button
              type="button"
              disabled={busy}
              onClick={() => onDelete(place.id)}
              aria-label={`Xoá ${place.name ?? 'địa điểm'}`}
              className="rounded-md p-1.5 text-ink-muted transition-colors hover:bg-danger-soft hover:text-danger disabled:opacity-50"
            >
              <Trash2
                className="size-3.5 shrink-0"
                strokeWidth={1.6}
                aria-hidden="true"
              />
            </button>
          </div>
        ) : null}
      </div>

      {editing ? (
        <form
          onSubmit={handleSave}
          className="mt-3 space-y-2.5 border-t border-black/8 pt-3"
        >
          <div className="flex items-center justify-between">
            <span className="text-xs font-medium text-ink-secondary">
              Chỉnh sửa điểm dừng
            </span>
            <button
              type="button"
              onClick={() => setEditing(false)}
              aria-label="Đóng chỉnh sửa điểm dừng"
              className="rounded p-0.5 text-ink-muted hover:text-ink"
            >
              <X
                className="size-3.5 shrink-0"
                strokeWidth={1.6}
                aria-hidden="true"
              />
            </button>
          </div>

          <input
            type="text"
            required
            maxLength={200}
            value={name}
            onChange={(event) => setName(event.target.value)}
            placeholder="Tên địa điểm"
            className="w-full rounded-lg border border-black/15 bg-surface px-3 py-1.5 text-base text-ink focus:border-accent focus:outline-none sm:text-sm"
          />

          <div className="grid grid-cols-2 gap-2 sm:grid-cols-3">
            <label className="space-y-1">
              <span className="block text-[11px] font-medium text-ink-secondary">
                Giờ bắt đầu
              </span>
              <input
                type="time"
                aria-label="Sửa giờ bắt đầu"
                value={startTime}
                onChange={(event) => {
                  setStartTime(event.target.value);
                  setSaveError(null);
                }}
                className="w-full rounded-lg border border-black/15 bg-surface px-2.5 py-1.5 font-mono text-base text-ink tabular-nums focus:border-accent focus:outline-none sm:text-xs"
              />
            </label>
            <label className="space-y-1">
              <span className="block text-[11px] font-medium text-ink-secondary">
                Giờ kết thúc
              </span>
              <input
                type="time"
                aria-label="Sửa giờ kết thúc"
                value={endTime}
                onChange={(event) => {
                  setEndTime(event.target.value);
                  setSaveError(null);
                }}
                className="w-full rounded-lg border border-black/15 bg-surface px-2.5 py-1.5 font-mono text-base text-ink tabular-nums focus:border-accent focus:outline-none sm:text-xs"
              />
            </label>
            <label className="col-span-2 space-y-1 sm:col-span-1">
              <span className="block text-[11px] font-medium text-ink-secondary">
                Hoạt động
              </span>
              <select
                value={activity}
                onChange={(event) =>
                  setActivity(event.target.value as PlaceActivity | '')
                }
                className="w-full rounded-lg border border-black/15 bg-surface px-2.5 py-1.5 text-base text-ink focus:border-accent focus:outline-none sm:text-xs"
              >
                <option value="">Hoạt động</option>
                {PLACE_ACTIVITY_OPTIONS.map((opt) => (
                  <option key={opt.value} value={opt.value}>
                    {opt.label}
                  </option>
                ))}
              </select>
            </label>
          </div>

          {timeError || saveError ? (
            <p role="alert" className="text-xs text-danger">
              {timeError ?? saveError}
            </p>
          ) : null}

          <textarea
            rows={2}
            maxLength={2000}
            value={note}
            onChange={(event) => setNote(event.target.value)}
            placeholder="Ghi chú cho nhóm"
            className="w-full rounded-lg border border-black/15 bg-surface px-3 py-1.5 text-base leading-normal text-ink focus:border-accent focus:outline-none sm:text-xs"
          />

          <div className="flex justify-end gap-2">
            <button
              type="button"
              onClick={() => setEditing(false)}
              className="rounded-lg border border-black/12 bg-surface px-3 py-1.5 text-xs font-medium text-ink transition-colors hover:bg-paper"
            >
              Huỷ
            </button>
            <button
              type="submit"
              disabled={busy || Boolean(timeError)}
              className="rounded-lg bg-accent px-3 py-1.5 text-xs font-medium text-white transition-colors hover:bg-accent-hover disabled:opacity-60"
            >
              Lưu thay đổi
            </button>
          </div>
        </form>
      ) : null}
    </li>
  );
};
