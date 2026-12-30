import { QueryClientContext } from '@tanstack/react-query';
import {
  useCallback,
  useContext,
  useEffect,
  useMemo,
  useState,
  type ReactNode,
} from 'react';
import {
  getAccessToken,
  refreshSession,
  setAccessToken,
  setSessionExpiredHandler,
} from '../../lib/api-client';
import {
  clearAllOfflineData,
  readOfflineUser,
  saveOfflineUser,
} from '../../lib/offline-cache';
import type { AuthResponse, AuthUser } from '../../types/api';
import { loginApi, logoutApi, registerApi } from './auth-api';
import { AuthContext } from './auth-store';

export const AuthProvider = ({ children }: { children: ReactNode }) => {
  const queryClient = useContext(QueryClientContext);
  const [user, setUser] = useState<AuthUser | null>(null);
  const [isLoading, setIsLoading] = useState(true);

  const resetQueryCache = useCallback(() => {
    if (!queryClient) {
      return;
    }
    void queryClient.cancelQueries();
    queryClient.clear();
  }, [queryClient]);

  const applySession = useCallback(
    (result: AuthResponse) => {
      const previousOffline = readOfflineUser();
      if (previousOffline && previousOffline.id !== result.user.id) {
        clearAllOfflineData();
      }
      resetQueryCache();
      setAccessToken(result.accessToken);
      saveOfflineUser(result.user);
      setUser(result.user);
    },
    [resetQueryCache],
  );

  useEffect(() => {
    let active = true;
    setSessionExpiredHandler(() => {
      clearAllOfflineData();
      resetQueryCache();
      setAccessToken(null);
      setUser(null);
    });

    void refreshSession().then((result) => {
      if (!active) {
        return;
      }
      if (result) {
        saveOfflineUser(result.user);
        setUser(result.user);
      } else if (
        typeof navigator !== 'undefined' &&
        navigator.onLine === false
      ) {
        const offlineUser = readOfflineUser();
        if (offlineUser) {
          setUser(offlineUser);
        }
      }
      setIsLoading(false);
    });

    const handleBackOnline = () => {
      if (!active || getAccessToken()) {
        return;
      }
      if (!readOfflineUser()) {
        return;
      }
      void refreshSession().then((result) => {
        if (!active) {
          return;
        }
        if (result) {
          saveOfflineUser(result.user);
          setUser(result.user);
        }
      });
    };

    window.addEventListener('online', handleBackOnline);

    return () => {
      active = false;
      window.removeEventListener('online', handleBackOnline);
      setSessionExpiredHandler(null);
    };
  }, [resetQueryCache]);

  const login = useCallback(
    async (email: string, password: string) => {
      const result = await loginApi(email, password);
      applySession(result);
    },
    [applySession],
  );

  const register = useCallback(
    async (email: string, password: string) => {
      const result = await registerApi(email, password);
      applySession(result);
    },
    [applySession],
  );

  const logout = useCallback(async () => {
    try {
      await logoutApi();
    } finally {
      clearAllOfflineData();
      resetQueryCache();
      setAccessToken(null);
      setUser(null);
    }
  }, [resetQueryCache]);

  const value = useMemo(
    () => ({ user, isLoading, login, register, logout }),
    [user, isLoading, login, register, logout],
  );

  return <AuthContext.Provider value={value}>{children}</AuthContext.Provider>;
};
