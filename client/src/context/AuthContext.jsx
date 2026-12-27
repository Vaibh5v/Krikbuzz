import { createContext, useCallback, useEffect, useMemo, useState } from 'react';
import { api, getStoredToken, setStoredToken, setUnauthorizedHandler } from '../services/api.js';

export const AuthContext = createContext(null);

export function AuthProvider({ children }) {
  const [user, setUser] = useState(null);
  const [loading, setLoading] = useState(Boolean(getStoredToken()));
  const [sessionExpired, setSessionExpired] = useState(false);

  const clearSession = useCallback((expired = false) => {
    setStoredToken(null);
    setUser(null);
    if (expired) setSessionExpired(true);
  }, []);

  useEffect(() => {
    setUnauthorizedHandler(() => clearSession(true));
    return () => setUnauthorizedHandler(null);
  }, [clearSession]);

  useEffect(() => {
    const token = getStoredToken();
    if (!token) {
      setLoading(false);
      return;
    }

    let cancelled = false;
    api
      .me()
      .then((res) => {
        if (!cancelled) {
          setUser(res.user);
          setSessionExpired(false);
        }
      })
      .catch(() => {
        if (!cancelled) clearSession(false);
      })
      .finally(() => {
        if (!cancelled) setLoading(false);
      });

    return () => {
      cancelled = true;
    };
  }, [clearSession]);

  const login = useCallback(async ({ email, password }) => {
    const res = await api.login({ email, password });
    setStoredToken(res.token);
    setUser(res.user);
    setSessionExpired(false);
    return res.user;
  }, []);

  const signup = useCallback(async ({ name, email, password }) => {
    const res = await api.signup({ name, email, password });
    setStoredToken(res.token);
    setUser(res.user);
    setSessionExpired(false);
    return res.user;
  }, []);

  const logout = useCallback(() => {
    clearSession(false);
  }, [clearSession]);

  const value = useMemo(
    () => ({
      user,
      loading,
      sessionExpired,
      isAuthenticated: Boolean(user),
      isAdmin: user?.role === 'admin',
      login,
      signup,
      logout,
      clearSessionExpired: () => setSessionExpired(false),
    }),
    [user, loading, sessionExpired, login, signup, logout]
  );

  return <AuthContext.Provider value={value}>{children}</AuthContext.Provider>;
}

