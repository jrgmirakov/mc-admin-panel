import { createContext, useCallback, useContext, useEffect, useState } from 'react';
import { api } from './api.js';

const AuthContext = createContext(null);

export function AuthProvider({ children }) {
  const [user, setUser] = useState(() => {
    const raw = localStorage.getItem('panel_user');
    return raw ? JSON.parse(raw) : null;
  });
  const [ready, setReady] = useState(false);
  const [needsSetup, setNeedsSetup] = useState(false);

  const applySession = useCallback((token, user) => {
    localStorage.setItem('panel_token', token);
    localStorage.setItem('panel_user', JSON.stringify(user));
    setUser(user);
  }, []);

  const login = useCallback(
    async (username, password) => {
      const data = await api.post('/api/auth/login', { username, password });
      applySession(data.token, data.user);
      return data.user;
    },
    [applySession]
  );

  const setup = useCallback(
    async (username, password) => {
      const data = await api.post('/api/auth/setup', { username, password });
      applySession(data.token, data.user);
      setNeedsSetup(false);
      return data.user;
    },
    [applySession]
  );

  // A fresh install (or my own dev machine before ADMIN_USERNAME/PASSWORD ever ran) has zero
  // accounts - check once so the app can show "create the first admin" instead of a login form
  // nobody can possibly pass.
  useEffect(() => {
    if (user) return;
    api
      .get('/api/auth/needs-setup')
      .then((res) => setNeedsSetup(!!res.needsSetup))
      .catch(() => {});
  }, [user]);

  const logout = useCallback(() => {
    localStorage.removeItem('panel_token');
    localStorage.removeItem('panel_user');
    setUser(null);
  }, []);

  const hasSection = useCallback(
    (section) => !!user && (user.role === 'admin' || user.sections?.includes(section)),
    [user]
  );

  const hasCapability = useCallback(
    (capability) => !!user && (user.role === 'admin' || user.capabilities?.includes(capability)),
    [user]
  );

  // Handles the /panel in-game clickable link: ?launch=<one-time-token>
  useEffect(() => {
    const params = new URLSearchParams(window.location.search);
    const launchToken = params.get('launch');
    if (!launchToken) {
      setReady(true);
      return;
    }
    api
      .post('/api/auth/launch', { token: launchToken })
      .then((data) => {
        applySession(data.token, data.user);
      })
      .catch(() => {
        // Not linked yet, or expired - fall through to normal login screen.
      })
      .finally(() => {
        window.history.replaceState({}, '', window.location.pathname);
        setReady(true);
      });
  }, [applySession]);

  return (
    <AuthContext.Provider value={{ user, login, logout, setup, needsSetup, hasSection, hasCapability, ready }}>
      {children}
    </AuthContext.Provider>
  );
}

export function useAuth() {
  return useContext(AuthContext);
}
