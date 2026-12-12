import { createContext, useCallback, useContext, useEffect, useMemo, useState } from 'react';
import { api } from '../services/api.js';

const AuthContext = createContext(null);
const TOKEN_KEY = 'aegisfit.session.token';
const USER_KEY = 'aegisfit.session.user';

function readCachedUser() {
  try { return JSON.parse(window.localStorage.getItem(USER_KEY) ?? 'null'); }
  catch { window.localStorage.removeItem(USER_KEY); return null; }
}

export function AuthProvider({ children }) {
  const [token, setToken] = useState(() => window.localStorage.getItem(TOKEN_KEY));
  const [user, setUser] = useState(readCachedUser);
  const [loading, setLoading] = useState(true);

  const clearSession = useCallback(() => {
    window.localStorage.removeItem(TOKEN_KEY);
    window.localStorage.removeItem(USER_KEY);
    setToken(null);
    setUser(null);
    setLoading(false);
  }, []);

  useEffect(() => {
    const onUnauthorized = () => clearSession();
    const onStorage = (event) => {
      if (event.key === TOKEN_KEY) setToken(event.newValue);
      if (event.key === USER_KEY) setUser(event.newValue ? readCachedUser() : null);
    };
    window.addEventListener('aegisfit:unauthorized', onUnauthorized);
    window.addEventListener('storage', onStorage);
    return () => {
      window.removeEventListener('aegisfit:unauthorized', onUnauthorized);
      window.removeEventListener('storage', onStorage);
    };
  }, [clearSession]);

  useEffect(() => {
    let active = true;
    if (!token) { setUser(null); setLoading(false); return undefined; }
    setLoading(true);
    api.profile(token).then((profile) => { if (active) { window.localStorage.setItem(USER_KEY, JSON.stringify(profile)); setUser(profile); } })
      .catch((issue) => { if (active && issue.status === 401) clearSession(); })
      .finally(() => { if (active) setLoading(false); });
    return () => { active = false; };
  }, [token, clearSession]);

  const acceptSession = useCallback((session) => {
    window.localStorage.setItem(TOKEN_KEY, session.token);
    window.localStorage.setItem(USER_KEY, JSON.stringify(session.user));
    setUser(session.user);
    setToken(session.token);
    setLoading(false);
  }, []);

  const login = useCallback(async (credentials) => acceptSession(await api.login(credentials)), [acceptSession]);
  const register = useCallback(async (details) => acceptSession(await api.register(details)), [acceptSession]);
  const logout = useCallback(async () => {
    const currentToken = token;
    try { if (currentToken) await api.logout(currentToken); }
    finally { clearSession(); }
  }, [clearSession, token]);
  const updateUser = useCallback((profile) => { window.localStorage.setItem(USER_KEY, JSON.stringify(profile)); setUser(profile); }, []);
  const value = useMemo(() => ({ token, user, loading, login, register, logout, updateUser }), [token, user, loading, login, register, logout, updateUser]);
  return <AuthContext.Provider value={value}>{children}</AuthContext.Provider>;
}

export function useAuth() {
  const context = useContext(AuthContext);
  if (!context) throw new Error('useAuth must be used within AuthProvider.');
  return context;
}
