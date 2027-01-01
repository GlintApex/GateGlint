import { createContext, useCallback, useContext, useEffect, useMemo, useState, type ReactNode } from 'react';
import type { GlintMe } from '@glintapex/contracts';
import { ApiError, redirectToLogin } from './apiClient.js';

type Status = 'loading' | 'authenticated' | 'unauthenticated' | 'error';
export interface AuthContextValue { status: Status; me: GlintMe | null; logout(): Promise<void>; reload(): void; /** Provider 的 authBase（已去掉末尾斜杠） */ authBase: string }

/** 仅允许绝对 http(s) URL 或站内相对路径，其余回退为 / */
function safeTarget(u: string | null | undefined): string {
  if (!u) return '/';
  if (u.startsWith('/') && !u.startsWith('//') && !u.startsWith('/\\')) return u;
  try {
    const p = new URL(u).protocol;
    return p === 'http:' || p === 'https:' ? u : '/';
  } catch {
    return '/';
  }
}

const Ctx = createContext<AuthContextValue | null>(null);

export function GlintAuthProvider({ children, authBase: rawAuthBase = '/auth', fetchImpl }: { children: ReactNode; authBase?: string; fetchImpl?: typeof fetch }) {
  const authBase = rawAuthBase.replace(/\/+$/, '');
  const doFetch = fetchImpl ?? ((...a: Parameters<typeof fetch>) => fetch(...a));
  const [status, setStatus] = useState<Status>('loading');
  const [me, setMe] = useState<GlintMe | null>(null);
  const [nonce, setNonce] = useState(0);

  useEffect(() => {
    let alive = true;
    setStatus('loading');
    doFetch(`${authBase}/me`, { credentials: 'include' })
      .then(async (r) => {
        if (!alive) return;
        if (r.status === 401) { setMe(null); setStatus('unauthenticated'); return; }
        if (!r.ok) { setStatus('error'); return; }
        setMe((await r.json()) as GlintMe);
        setStatus('authenticated');
      })
      .catch(() => alive && setStatus('error'));
    return () => { alive = false; };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [authBase, nonce]);

  const logout = useCallback(async () => {
    let r: Response;
    try {
      r = await doFetch(`${authBase}/logout`, { method: 'POST', credentials: 'include' });
    } catch {
      // 网络故障：会话仍有效，不跳转，交给调用方展示错误
      throw new ApiError(0, null);
    }
    const body = (await r.json().catch(() => null)) as { endSessionUrl?: string | null } | null;
    if (!r.ok) throw new ApiError(r.status, body);
    window.location.assign(safeTarget(body?.endSessionUrl));
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [authBase]);

  const value = useMemo<AuthContextValue>(() => ({ status, me, logout, reload: () => setNonce((n) => n + 1), authBase }), [status, me, logout, authBase]);
  return <Ctx.Provider value={value}>{children}</Ctx.Provider>;
}

export function useAuth(): AuthContextValue {
  const v = useContext(Ctx);
  if (!v) throw new Error('useAuth must be used inside <GlintAuthProvider>');
  return v;
}

/** 未登录时跳转登录；error（网络/5xx）时不跳转，由页面显示错误，避免重定向死循环 */
export function useRequireAuth(): AuthContextValue {
  const v = useAuth();
  useEffect(() => { if (v.status === 'unauthenticated') redirectToLogin(v.authBase); }, [v.status, v.authBase]);
  return v;
}
