const TTL_CACHE_PREFIX = 'travelbag.public-cache.v1.';
const DEFAULT_MAX_ENTRIES = 40;

type TtlCacheEnvelope<T> = {
  expiresAt: number;
  storedAt: number;
  value: T;
};

export const WEATHER_FORECAST_TTL_MS = 3 * 60 * 60_000;
export const WEATHER_ARCHIVE_TTL_MS = 30 * 24 * 60 * 60_000;
export const ROAD_ROUTE_TTL_MS = 24 * 60 * 60_000;

const safeStorage = (): Storage | null => {
  try {
    if (typeof window === 'undefined' || !window.localStorage) {
      return null;
    }
    return window.localStorage;
  } catch {
    return null;
  }
};

export const readTtlCache = <T>(key: string, now = Date.now()): T | null => {
  const storage = safeStorage();
  if (!storage) {
    return null;
  }
  const fullKey = `${TTL_CACHE_PREFIX}${key}`;
  try {
    const raw = storage.getItem(fullKey);
    if (!raw) {
      return null;
    }
    const parsed = JSON.parse(raw) as Partial<TtlCacheEnvelope<T>>;
    if (
      typeof parsed.expiresAt !== 'number' ||
      !('value' in parsed) ||
      parsed.expiresAt <= now
    ) {
      storage.removeItem(fullKey);
      return null;
    }
    return parsed.value as T;
  } catch {
    return null;
  }
};

const evictIfNeeded = (
  storage: Storage,
  maxEntries: number,
  now: number,
): void => {
  const entries: Array<{ key: string; storedAt: number; expiresAt: number }> =
    [];

  for (let i = 0; i < storage.length; i += 1) {
    const key = storage.key(i);
    if (!key || !key.startsWith(TTL_CACHE_PREFIX)) {
      continue;
    }
    try {
      const parsed = JSON.parse(storage.getItem(key) ?? '') as {
        storedAt?: number;
        expiresAt?: number;
      };
      entries.push({
        key,
        storedAt: typeof parsed.storedAt === 'number' ? parsed.storedAt : 0,
        expiresAt: typeof parsed.expiresAt === 'number' ? parsed.expiresAt : 0,
      });
    } catch {
      storage.removeItem(key);
    }
  }

  // First remove expired entries
  const alive: typeof entries = [];
  for (const entry of entries) {
    if (entry.expiresAt <= now) {
      storage.removeItem(entry.key);
    } else {
      alive.push(entry);
    }
  }

  if (alive.length <= maxEntries) {
    return;
  }

  // Evict oldest entries (LRU-by-insert) to stay within budget
  alive.sort((a, b) => a.storedAt - b.storedAt);
  const toRemove = alive.length - maxEntries;
  for (let i = 0; i < toRemove; i += 1) {
    storage.removeItem(alive[i].key);
  }
};

export const writeTtlCache = <T>(
  key: string,
  value: T,
  ttlMs: number,
  maxEntries = DEFAULT_MAX_ENTRIES,
  now = Date.now(),
): void => {
  const storage = safeStorage();
  if (!storage || ttlMs <= 0) {
    return;
  }
  const envelope: TtlCacheEnvelope<T> = {
    expiresAt: now + ttlMs,
    storedAt: now,
    value,
  };
  try {
    storage.setItem(`${TTL_CACHE_PREFIX}${key}`, JSON.stringify(envelope));
    evictIfNeeded(storage, maxEntries, now);
  } catch {
    // Ignore storage quota exceeded
  }
};

export const clearTtlCache = (): void => {
  const storage = safeStorage();
  if (!storage) {
    return;
  }
  try {
    const keys: string[] = [];
    for (let i = 0; i < storage.length; i += 1) {
      const key = storage.key(i);
      if (key && key.startsWith(TTL_CACHE_PREFIX)) {
        keys.push(key);
      }
    }
    for (const key of keys) {
      storage.removeItem(key);
    }
  } catch {
    // Ignore storage failures
  }
};
