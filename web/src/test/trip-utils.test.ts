import { describe, expect, it } from 'vitest';
import {
  addDaysToIsoDate,
  buildCreateTripPayload,
  formatDateRangeVi,
} from '../lib/trip-utils';

describe('trip-utils', () => {
  it('adds days accurately across month boundaries', () => {
    expect(addDaysToIsoDate('2026-12-30', 3)).toBe('2027-01-02');
  });

  it('builds a CreateTrip payload with contiguous days and matching dates', () => {
    const payload = buildCreateTripPayload({
      name: '  Đà Lạt 3 ngày  ',
      startDate: '2026-12-18',
      numberOfDays: 3,
      note: '  Đi xe giường nằm  ',
    });

    expect(payload.id).toMatch(/^trip-/);
    expect(payload.name).toBe('Đà Lạt 3 ngày');
    expect(payload.note).toBe('Đi xe giường nằm');
    expect(payload.days).toEqual([
      { id: 'day-1', dayNumber: 1, date: '2026-12-18', places: [] },
      { id: 'day-2', dayNumber: 2, date: '2026-12-19', places: [] },
      { id: 'day-3', dayNumber: 3, date: '2026-12-20', places: [] },
    ]);
  });

  it('formats single-day and multi-day ranges in Vietnamese date order', () => {
    expect(formatDateRangeVi('2026-12-18', 1)).toBe('18/12/2026');
    expect(formatDateRangeVi('2026-12-18', 3)).toBe('18/12/2026 – 20/12/2026');
  });
});
