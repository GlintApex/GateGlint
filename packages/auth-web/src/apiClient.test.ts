import { describe, it, expect, vi } from 'vitest';
import { createApiClient, ApiError, loginUrl } from './apiClient.js';

const respond = (status: number, body?: unknown) => vi.fn(async () => new Response(body === undefined ? null : JSON.stringify(body), { status }));

describe('apiClient', () => {
  it('携带 cookie、序列化 JSON，不设置 Authorization', async () => {
    const fetchImpl = respond(200, { ok: 1 });
    const api = createApiClient({ baseUrl: '/api', fetchImpl });
    expect(await api.post('/x', { a: 1 })).toEqual({ ok: 1 });
    const [url, init] = fetchImpl.mock.calls[0] as unknown as [string, RequestInit];
    expect(url).toBe('/api/x');
    expect(init.credentials).toBe('include');
    expect(new Headers(init.headers).get('authorization')).toBeNull();
    expect(init.body).toBe('{"a":1}');
  });
  it('401 触发 onUnauthorized 并抛 ApiError', async () => {
    const onUnauthorized = vi.fn();
    const api = createApiClient({ fetchImpl: respond(401), onUnauthorized });
    await expect(api.get('/x')).rejects.toBeInstanceOf(ApiError);
    expect(onUnauthorized).toHaveBeenCalledOnce();
  });
  it('非 2xx 抛出带响应体的 ApiError；204 返回 undefined', async () => {
    await expect(createApiClient({ fetchImpl: respond(403, { error: 'forbidden' }) }).get('/x')).rejects.toMatchObject({ status: 403, body: { error: 'forbidden' } });
    expect(await createApiClient({ fetchImpl: respond(204) }).delete('/x')).toBeUndefined();
  });
  it('request() 通用方法：带体时发送 JSON 与 content-type，无体时不发送 content-type', async () => {
    const fetchImpl = respond(200, { ok: 1 });
    const api = createApiClient({ fetchImpl });
    await api.request('DELETE', '/x', { a: 1 });
    const [, init] = fetchImpl.mock.calls[0] as unknown as [string, RequestInit];
    expect(init.method).toBe('DELETE');
    expect(init.body).toBe('{"a":1}');
    expect(new Headers(init.headers).get('content-type')).toBe('application/json');
    await api.request('DELETE', '/y');
    const [, init2] = fetchImpl.mock.calls[1] as unknown as [string, RequestInit];
    expect(init2.body).toBeUndefined();
    expect(new Headers(init2.headers).get('content-type')).toBeNull();
  });
  it('loginUrl 默认使用当前路径', () => {
    window.history.replaceState(null, '', '/projects/1?tab=a');
    expect(loginUrl()).toBe('/auth/login?returnTo=%2Fprojects%2F1%3Ftab%3Da');
  });
  it('loginUrl 对象参数：screen=signup 直达注册页；其他 screen 被忽略', () => {
    expect(loginUrl({ returnTo: '/x', screen: 'signup' })).toBe('/auth/login?returnTo=%2Fx&screen=signup');
    expect(loginUrl({ returnTo: '/x', authBase: '/api/auth/', screen: 'signup' })).toBe('/api/auth/login?returnTo=%2Fx&screen=signup');
    expect(loginUrl({ returnTo: '/x', screen: 'foo' as never })).toBe('/auth/login?returnTo=%2Fx');
  });
  it('loginUrl 支持 authBase（末尾斜杠被忽略）', () => {
    expect(loginUrl('/x', '/api/auth')).toBe('/api/auth/login?returnTo=%2Fx');
    expect(loginUrl('/x', '/api/auth/')).toBe('/api/auth/login?returnTo=%2Fx');
  });
});
