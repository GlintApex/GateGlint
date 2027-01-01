import { describe, it, expect, vi, beforeEach } from 'vitest';
import { createApiClient, __resetRedirectGuardForTests } from './apiClient.js';

const assign = vi.fn();
const setPath = (pathname: string) => Object.defineProperty(window, 'location', { value: { assign, pathname, search: '' }, writable: true, configurable: true });
const r401 = () => vi.fn(async () => new Response(null, { status: 401 }));

describe('redirectToLogin 保护', () => {
  beforeEach(() => { assign.mockClear(); __resetRedirectGuardForTests(); });

  it('并发多个 401 只跳转一次', async () => {
    setPath('/p');
    const api = createApiClient({ fetchImpl: r401() });
    await Promise.allSettled([api.get('/a'), api.get('/b')]);
    expect(assign).toHaveBeenCalledOnce();
  });

  it('在 /auth/ 路径下不跳转', async () => {
    setPath('/auth/callback');
    await Promise.allSettled([createApiClient({ fetchImpl: r401() }).get('/a')]);
    expect(assign).not.toHaveBeenCalled();
  });

  it('authBase：默认 onUnauthorized 跳到前缀下的登录地址', async () => {
    setPath('/p');
    await Promise.allSettled([createApiClient({ fetchImpl: r401(), authBase: '/api/auth' }).get('/a')]);
    expect(assign).toHaveBeenCalledWith('/api/auth/login?returnTo=%2Fp');
  });

  it('authBase：在 authBase 路径下不跳转', async () => {
    setPath('/api/auth/callback');
    await Promise.allSettled([createApiClient({ fetchImpl: r401(), authBase: '/api/auth' }).get('/a')]);
    expect(assign).not.toHaveBeenCalled();
  });
});
