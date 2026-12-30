import { afterEach, describe, expect, it, vi } from 'vitest';
import {
  clearAllOfflineData,
  fetchWithOfflineFallback,
  readOfflineSnapshot,
  readOfflineUser,
  saveOfflineSnapshot,
  saveOfflineUser,
} from '../lib/offline-cache';
import { clearTtlCache, readTtlCache, writeTtlCache } from '../lib/ttl-cache';

describe('offline-cache user isolation & fallback', () => {
  afterEach(() => {
    clearAllOfflineData();
    clearTtlCache();
    vi.restoreAllMocks();
  });

  it('isolates snapshots by userId and wipes everything on clearAllOfflineData', () => {
    saveOfflineUser({ id: 'user-a', email: 'a@travelbag.app' });
    saveOfflineSnapshot('user-a', 'trips-summaries', [{ id: 'trip-a' }]);
    saveOfflineSnapshot('user-b', 'trips-summaries', [{ id: 'trip-b' }]);

    expect(readOfflineUser()).toEqual({
      id: 'user-a',
      email: 'a@travelbag.app',
    });
    expect(
      readOfflineSnapshot<Array<{ id: string }>>('user-a', 'trips-summaries')
        ?.data,
    ).toEqual([{ id: 'trip-a' }]);
    expect(
      readOfflineSnapshot<Array<{ id: string }>>('user-b', 'trips-summaries')
        ?.data,
    ).toEqual([{ id: 'trip-b' }]);

    clearAllOfflineData();

    expect(readOfflineUser()).toBeNull();
    expect(readOfflineSnapshot('user-a', 'trips-summaries')).toBeNull();
    expect(readOfflineSnapshot('user-b', 'trips-summaries')).toBeNull();
  });

  it('persists fresh responses and serves cached snapshot on network failure', async () => {
    const fresh = await fetchWithOfflineFallback('user-a', 'trip:1', () =>
      Promise.resolve({ id: '1', name: 'Đà Lạt' }),
    );
    expect(fresh).toEqual({ id: '1', name: 'Đà Lạt' });

    const offlineFallback = await fetchWithOfflineFallback(
      'user-a',
      'trip:1',
      () => Promise.reject(new TypeError('Failed to fetch')),
    );
    expect(offlineFallback).toEqual({ id: '1', name: 'Đà Lạt' });
  });

  it('expires stale TTL entries and evicts oldest entries when exceeding maxEntries', () => {
    writeTtlCache('k1', 'v1', 1000, 2, 1000);
    writeTtlCache('k2', 'v2', 1000, 2, 1100);
    expect(readTtlCache('k1', 1500)).toBe('v1');
    expect(readTtlCache('k1', 2500)).toBeNull();

    writeTtlCache('a', 1, 10_000, 2, 5000);
    writeTtlCache('b', 2, 10_000, 2, 5100);
    writeTtlCache('c', 3, 10_000, 2, 5200);
    expect(readTtlCache('a', 5300)).toBeNull();
    expect(readTtlCache('b', 5300)).toBe(2);
    expect(readTtlCache('c', 5300)).toBe(3);
  });
});
