import type { AuthUser } from '../types/api';
import { ApiClientError } from './api-client';

const PREFIX = 'travelbag.offline.v1.';
const USER_KEY = `${PREFIX}session-user`;

export type OfflineSnapshot<T> = {
  savedAt: string;
  data: T;
};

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

export const isLikelyNetworkError = (error: unknown): boolean => {
  if (error instanceof ApiClientError) {
    return false;
  }
  if (typeof navigator !== 'undefined' && navigator.onLine === false) {
    return true;
  }
  return error instanceof TypeError;
};

export const saveOfflineUser = (user: AuthUser): void => {
  const storage = safeStorage();
  if (!storage) {
    return;
  }
  try {
    storage.setItem(
      USER_KEY,
      JSON.stringify({ id: user.id, email: user.email }),
    );
  } catch {
    // Ignore quota errors
  }
};

export const readOfflineUser = (): AuthUser | null => {
  const storage = safeStorage();
  if (!storage) {
    return null;
  }
  try {
    const raw = storage.getItem(USER_KEY);
    if (!raw) {
      return null;
    }
    const parsed = JSON.parse(raw) as Partial<AuthUser>;
    if (typeof parsed.id === 'string' && typeof parsed.email === 'string') {
      return { id: parsed.id, email: parsed.email };
    }
    return null;
  } catch {
    return null;
  }
};

export const saveOfflineSnapshot = <T>(
  userId: string | undefined,
  key: string,
  data: T,
): void => {
  if (!userId) {
    return;
  }
  const storage = safeStorage();
  if (!storage) {
    return;
  }
  const payload: OfflineSnapshot<T> = {
    savedAt: new Date().toISOString(),
    data,
  };
  try {
    storage.setItem(`${PREFIX}${userId}.${key}`, JSON.stringify(payload));
  } catch {
    // Ignore storage quota exceeded
  }
};

export const readOfflineSnapshot = <T>(
  userId: string | undefined,
  key: string,
): OfflineSnapshot<T> | null => {
  if (!userId) {
    return null;
  }
  const storage = safeStorage();
  if (!storage) {
    return null;
  }
  try {
    const raw = storage.getItem(`${PREFIX}${userId}.${key}`);
    if (!raw) {
      return null;
    }
    const parsed = JSON.parse(raw) as Partial<OfflineSnapshot<T>>;
    if (typeof parsed.savedAt === 'string' && 'data' in parsed) {
      return parsed as OfflineSnapshot<T>;
    }
    return null;
  } catch {
    return null;
  }
};

export const clearAllOfflineData = (): void => {
  const storage = safeStorage();
  if (!storage) {
    return;
  }
  try {
    const keysToRemove: string[] = [];
    for (let index = 0; index < storage.length; index += 1) {
      const key = storage.key(index);
      if (key && key.startsWith(PREFIX)) {
        keysToRemove.push(key);
      }
    }
    for (const key of keysToRemove) {
      storage.removeItem(key);
    }
  } catch {
    // Ignore storage failures
  }
};

export const fetchWithOfflineFallback = async <T>(
  userId: string | undefined,
  snapshotKey: string,
  fetcher: () => Promise<T>,
): Promise<T> => {
  if (typeof navigator !== 'undefined' && navigator.onLine === false) {
    const cached = readOfflineSnapshot<T>(userId, snapshotKey);
    if (cached) {
      return cached.data;
    }
  }

  try {
    const fresh = await fetcher();
    saveOfflineSnapshot(userId, snapshotKey, fresh);
    return fresh;
  } catch (error) {
    if (isLikelyNetworkError(error)) {
      const cached = readOfflineSnapshot<T>(userId, snapshotKey);
      if (cached) {
        return cached.data;
      }
    }
    throw error;
  }
};
