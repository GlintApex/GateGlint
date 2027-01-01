import { describe, it, expect, vi, afterEach } from 'vitest';
import { render, screen, waitFor, cleanup, act } from '@testing-library/react';
import { ApiError, __resetRedirectGuardForTests } from './apiClient.js';
import { GlintAuthProvider, useAuth, useRequireAuth } from './AuthProvider.js';

function Show({ require = false }: { require?: boolean }) {
  const a = require ? useRequireAuth() : useAuth();
  return <div data-testid="s">{a.status}:{a.me?.user.email ?? ''}</div>;
}
const me = { user: { glintId: 'g', email: 'a@example.com', name: 'A', picture: null }, orgs: [] };

describe('GlintAuthProvider', () => {
  afterEach(cleanup);
  const assign = vi.fn();
  Object.defineProperty(window, 'location', { value: { ...window.location, assign, pathname: '/p', search: '' }, writable: true });

  it('authenticated', async () => {
    const fetchImpl = vi.fn(async () => new Response(JSON.stringify(me), { status: 200 }));
    render(<GlintAuthProvider fetchImpl={fetchImpl}><Show /></GlintAuthProvider>);
    expect(screen.getByTestId('s').textContent).toBe('loading:');
    await waitFor(() => expect(screen.getByTestId('s').textContent).toBe('authenticated:a@example.com'));
  });

  it('unauthenticated + useRequireAuth → 跳转登录', async () => {
    assign.mockClear();
    const fetchImpl = vi.fn(async () => new Response(null, { status: 401 }));
    render(<GlintAuthProvider fetchImpl={fetchImpl}><Show require /></GlintAuthProvider>);
    await waitFor(() => expect(assign).toHaveBeenCalledWith('/auth/login?returnTo=%2Fp'));
  });

  it('authBase 前缀：请求 /api/auth/me，未登录时 useRequireAuth 跳到 /api/auth/login', async () => {
    assign.mockClear();
    __resetRedirectGuardForTests();
    const fetchImpl = vi.fn(async () => new Response(null, { status: 401 }));
    render(<GlintAuthProvider authBase="/api/auth" fetchImpl={fetchImpl}><Show require /></GlintAuthProvider>);
    await waitFor(() => expect(assign).toHaveBeenCalledWith('/api/auth/login?returnTo=%2Fp'));
    expect(fetchImpl).toHaveBeenCalledWith('/api/auth/me', { credentials: 'include' });
  });

  it('网络错误 → error，且不跳转（避免 Gate/API 故障时死循环）', async () => {
    assign.mockClear();
    const fetchImpl = vi.fn(async () => { throw new TypeError('network'); });
    render(<GlintAuthProvider fetchImpl={fetchImpl}><Show require /></GlintAuthProvider>);
    await waitFor(() => expect(screen.getByTestId('s').textContent).toBe('error:'));
    expect(assign).not.toHaveBeenCalled();
  });

  it('logout → POST 后跳到 endSessionUrl', async () => {
    assign.mockClear();
    const fetchImpl = vi.fn(async (url: string) => url.endsWith('/logout')
      ? new Response(JSON.stringify({ endSessionUrl: 'https://id.example.com/oidc/session/end?client_id=x' }), { status: 200 })
      : new Response(JSON.stringify(me), { status: 200 }));
    let logout: () => Promise<void> = async () => {};
    function Grab() { logout = useAuth().logout; return null; }
    render(<GlintAuthProvider fetchImpl={fetchImpl as unknown as typeof fetch}><Grab /></GlintAuthProvider>);
    await act(async () => { await logout(); });
    expect(assign).toHaveBeenCalledWith('https://id.example.com/oidc/session/end?client_id=x');
  });

  async function logoutWith(fetchImpl: typeof fetch) {
    let logout: () => Promise<void> = async () => {};
    function Grab() { logout = useAuth().logout; return null; }
    render(<GlintAuthProvider fetchImpl={fetchImpl}><Grab /></GlintAuthProvider>);
    await act(async () => {});
    return logout;
  }

  it('logout 返回 500 → 抛 ApiError 且不跳转', async () => {
    assign.mockClear();
    const logout = await logoutWith((async (url: string) => url.endsWith('/logout') ? new Response(null, { status: 500 }) : new Response(JSON.stringify(me), { status: 200 })) as unknown as typeof fetch);
    await act(async () => { await expect(logout()).rejects.toBeInstanceOf(ApiError); });
    expect(assign).not.toHaveBeenCalled();
  });

  it('logout 网络错误 → 抛 ApiError 且不跳转', async () => {
    assign.mockClear();
    const logout = await logoutWith((async (url: string) => { if (url.endsWith('/logout')) throw new TypeError('network'); return new Response(JSON.stringify(me), { status: 200 }); }) as unknown as typeof fetch);
    await act(async () => { await expect(logout()).rejects.toMatchObject({ status: 0 }); });
    expect(assign).not.toHaveBeenCalled();
  });

  it('logout 的 endSessionUrl 为 javascript: → 跳转 /', async () => {
    assign.mockClear();
    const logout = await logoutWith((async (url: string) => url.endsWith('/logout') ? new Response(JSON.stringify({ endSessionUrl: 'javascript:alert(1)' }), { status: 200 }) : new Response(JSON.stringify(me), { status: 200 })) as unknown as typeof fetch);
    await act(async () => { await logout(); });
    expect(assign).toHaveBeenCalledWith('/');
  });
});
