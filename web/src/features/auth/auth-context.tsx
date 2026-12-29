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
  refreshSession,
  setAccessToken,
  setSessionExpiredHandler,
} from '../../lib/api-client';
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
      resetQueryCache();
      setAccessToken(result.accessToken);
      setUser(result.user);
    },
    [resetQueryCache],
  );

  useEffect(() => {
    let active = true;
    setSessionExpiredHandler(() => {
      resetQueryCache();
      setAccessToken(null);
      setUser(null);
    });

    void refreshSession().then((result) => {
      if (!active) {
        return;
      }
      if (result) {
        setUser(result.user);
      }
      setIsLoading(false);
    });

    return () => {
      active = false;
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
