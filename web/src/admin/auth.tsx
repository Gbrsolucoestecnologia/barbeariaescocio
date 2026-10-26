import { createContext, useCallback, useContext, useEffect, useMemo, useState, type ReactNode } from 'react';
import { api } from '../lib/api';

export interface Me {
  id: number; name: string; email: string; role: string; role_name: string; professional_id: number | null;
  must_change_password: boolean; permissions: string[];
}

interface AuthCtx { me: Me | null; loading: boolean; refresh: () => Promise<void>; logout: () => Promise<void>; can: (...p: string[]) => boolean }
const Ctx = createContext<AuthCtx>(null as any);

export function AuthProvider({ children }: { children: ReactNode }) {
  const [me, setMe] = useState<Me | null>(null);
  const [loading, setLoading] = useState(true);
  const refresh = useCallback(async () => {
    try {
      setMe(await api.get<Me>('/api/auth/me'));
    } catch {
      setMe(null);
    } finally {
      setLoading(false);
    }
  }, []);
  const logout = useCallback(async () => {
    await api.post('/api/auth/logout').catch(() => {});
    setMe(null);
  }, []);
  useEffect(() => {
    void refresh();
    const expired = () => setMe(null);
    const must = () => void refresh();
    window.addEventListener('auth:expired', expired);
    window.addEventListener('auth:must-change', must);
    return () => {
      window.removeEventListener('auth:expired', expired);
      window.removeEventListener('auth:must-change', must);
    };
  }, [refresh]);
  // A interface só esconde o que o usuário não pode usar; quem realmente bloqueia é o servidor.
  const can = useCallback((...p: string[]) => !!me && p.some((x) => me.permissions.includes(x)), [me]);
  return <Ctx.Provider value={useMemo(() => ({ me, loading, refresh, logout, can }), [me, loading, refresh, logout, can])}>{children}</Ctx.Provider>;
}

export const useAuth = () => useContext(Ctx);
