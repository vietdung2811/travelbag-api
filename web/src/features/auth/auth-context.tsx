import {
  useCallback,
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
  const [user, setUser] = useState<AuthUser | null>(null);
  const [isLoading, setIsLoading] = useState(true);

  const applySession = useCallback((result: AuthResponse) => {
    setAccessToken(result.accessToken);
    setUser(result.user);
  }, []);

  useEffect(() => {
    let active = true;
    setSessionExpiredHandler(() => {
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
  }, []);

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
      setAccessToken(null);
      setUser(null);
    }
  }, []);

  const value = useMemo(
    () => ({ user, isLoading, login, register, logout }),
    [user, isLoading, login, register, logout],
  );

  return <AuthContext.Provider value={value}>{children}</AuthContext.Provider>;
};
