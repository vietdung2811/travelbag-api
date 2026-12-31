import type { ApiErrorPayload, AuthResponse } from '../types/api';

export class ApiClientError extends Error {
  readonly status: number;
  readonly code: string;
  readonly errors?: Record<string, string[]>;
  readonly currentVersion?: number;

  constructor(status: number, payload: ApiErrorPayload) {
    super(payload.message);
    this.name = 'ApiClientError';
    this.status = status;
    this.code = payload.code;
    this.errors = payload.errors;
    this.currentVersion = payload.currentVersion;
  }
}

type RequestOptions = {
  method?: 'GET' | 'POST' | 'PATCH' | 'PUT' | 'DELETE';
  body?: unknown;
  headers?: Record<string, string>;
  skipAuth?: boolean;
  skipRefresh?: boolean;
};

let accessToken: string | null = null;
let refreshPromise: Promise<AuthResponse | null> | null = null;
let onSessionExpired: (() => void) | null = null;

const apiBaseUrl = (): string =>
  ((import.meta.env.VITE_API_BASE_URL as string | undefined) ?? '').replace(
    /\/+$/,
    '',
  );

export const setAccessToken = (token: string | null): void => {
  accessToken = token;
};

export const getAccessToken = (): string | null => accessToken;

export const setSessionExpiredHandler = (
  handler: (() => void) | null,
): void => {
  onSessionExpired = handler;
};

const parseJsonSafe = async (response: Response): Promise<unknown> => {
  if (response.status === 204) {
    return undefined;
  }
  const text = await response.text();
  if (!text) {
    return undefined;
  }
  try {
    return JSON.parse(text) as unknown;
  } catch {
    return undefined;
  }
};

export const buildApiUrl = (path: string): string => {
  const normalized = path.startsWith('/') ? path : `/${path}`;
  return `${apiBaseUrl()}${normalized}`;
};

const buildUrl = buildApiUrl;

export const refreshSession = async (): Promise<AuthResponse | null> => {
  if (!refreshPromise) {
    refreshPromise = (async () => {
      try {
        const response = await fetch(buildUrl('/v1/auth/refresh'), {
          method: 'POST',
          credentials: 'include',
          cache: 'no-store',
        });
        if (!response.ok) {
          accessToken = null;
          return null;
        }
        const data = (await parseJsonSafe(response)) as
          AuthResponse | undefined;
        if (!data?.accessToken) {
          accessToken = null;
          return null;
        }
        accessToken = data.accessToken;
        return data;
      } catch {
        return null;
      } finally {
        refreshPromise = null;
      }
    })();
  }
  return refreshPromise;
};

export const apiRequest = async <T>(
  path: string,
  options: RequestOptions = {},
): Promise<T> => {
  const execute = async (token: string | null): Promise<Response> => {
    const headers: Record<string, string> = {
      ...(options.headers ?? {}),
    };
    if (options.body !== undefined) {
      headers['Content-Type'] = 'application/json';
    }
    if (!options.skipAuth && token) {
      headers.Authorization = `Bearer ${token}`;
    }

    return fetch(buildUrl(path), {
      method: options.method ?? 'GET',
      credentials: 'include',
      cache: 'no-store',
      headers,
      body:
        options.body !== undefined ? JSON.stringify(options.body) : undefined,
    });
  };

  let response = await execute(accessToken);

  if (
    response.status === 401 &&
    !options.skipAuth &&
    !options.skipRefresh &&
    !path.startsWith('/v1/auth/')
  ) {
    const refreshed = await refreshSession();
    if (refreshed?.accessToken) {
      response = await execute(refreshed.accessToken);
    } else {
      onSessionExpired?.();
    }
  }

  const data = await parseJsonSafe(response);

  if (!response.ok) {
    const fallback: ApiErrorPayload = {
      code: 'REQUEST_FAILED',
      message: 'Không thể hoàn tất yêu cầu. Vui lòng thử lại.',
    };
    const payload =
      data && typeof data === 'object' && 'code' in data && 'message' in data
        ? (data as ApiErrorPayload)
        : fallback;
    throw new ApiClientError(response.status, payload);
  }

  return data as T;
};

export const apiBlobRequest = async (
  path: string,
): Promise<{ blob: Blob; contentType: string }> => {
  const execute = async (token: string | null): Promise<Response> => {
    const headers: Record<string, string> = {};
    if (token) {
      headers.Authorization = `Bearer ${token}`;
    }
    return fetch(buildUrl(path), {
      method: 'GET',
      credentials: 'include',
      cache: 'no-store',
      headers,
    });
  };

  let response = await execute(accessToken);

  if (response.status === 401 && !path.startsWith('/v1/auth/')) {
    const refreshed = await refreshSession();
    if (refreshed?.accessToken) {
      response = await execute(refreshed.accessToken);
    } else {
      onSessionExpired?.();
    }
  }

  if (!response.ok) {
    const data = await parseJsonSafe(response);
    const fallback: ApiErrorPayload = {
      code: 'REQUEST_FAILED',
      message: 'Không thể tải tệp. Vui lòng thử lại.',
    };
    const payload =
      data && typeof data === 'object' && 'code' in data && 'message' in data
        ? (data as ApiErrorPayload)
        : fallback;
    throw new ApiClientError(response.status, payload);
  }

  const blob = await response.blob();
  const contentType =
    response.headers.get('Content-Type') ??
    blob.type ??
    'application/octet-stream';
  return { blob, contentType };
};
