// Login state for the mandal app. On start it tries the refresh cookie, so a member who logged
// in before stays logged in. The access token lives only in memory (see shared api-client).
import { createContext, useCallback, useContext, useEffect, useMemo, useState, type ReactNode } from 'react';
import { Navigate } from 'react-router';
import type { MeResponse, MemberAuthResponse } from '@vargani/shared';
import { PageLoading } from '../components/PageLoading';
import { api } from '../lib/api';
import { setLanguage } from '../lib/i18n';
import { readSavedLang } from '../lib/lang';

type Status = 'loading' | 'anonymous' | 'authenticated';

interface AuthContextValue {
  status: Status;
  me: MeResponse | null;
  login(mobile: string, code: string): Promise<void>;
  logout(): Promise<void>;
  setMe(me: MeResponse): void;
}

const AuthContext = createContext<AuthContextValue | null>(null);

export function AuthProvider({ children, onLogout }: { children: ReactNode; onLogout?: () => void }) {
  const [status, setStatus] = useState<Status>('loading');
  const [me, setMe] = useState<MeResponse | null>(null);

  const applySession = useCallback(async (session: MemberAuthResponse) => {
    api.setAccessToken(session.accessToken);
    // Use the member's saved language unless this browser already has an explicit choice.
    if (!readSavedLang()) await setLanguage(session.user.preferredLang, false);
    setMe({ user: session.user, memberships: session.memberships });
    setStatus('authenticated');
  }, []);

  useEffect(() => {
    let cancelled = false;
    api
      .refresh<MemberAuthResponse>()
      .then(async (session) => {
        if (cancelled) return;
        if (session) await applySession(session);
        else setStatus('anonymous');
      })
      .catch(() => !cancelled && setStatus('anonymous'));
    return () => {
      cancelled = true;
    };
  }, [applySession]);

  const login = useCallback(
    async (mobile: string, code: string) => {
      const session = await api.request<MemberAuthResponse>('/api/v1/auth/otp/verify', {
        method: 'POST',
        body: { mobile, code },
        auth: false,
      });
      await applySession(session);
    },
    [applySession],
  );

  const logout = useCallback(async () => {
    await api.request('/api/v1/auth/logout', { method: 'POST', auth: false }).catch(() => undefined);
    api.setAccessToken(null);
    setMe(null);
    setStatus('anonymous');
    onLogout?.();
  }, [onLogout]);

  const value = useMemo(() => ({ status, me, login, logout, setMe }), [status, me, login, logout]);
  return <AuthContext.Provider value={value}>{children}</AuthContext.Provider>;
}

export function useAuth(): AuthContextValue {
  const value = useContext(AuthContext);
  if (!value) throw new Error('useAuth() must be used inside <AuthProvider>');
  return value;
}

/** Sends visitors who are not logged in to the login page. */
export function RequireAuth({ children }: { children: ReactNode }) {
  const { status } = useAuth();
  if (status === 'loading') return <PageLoading />;
  if (status === 'anonymous') return <Navigate to="/app/login" replace />;
  return <>{children}</>;
}
