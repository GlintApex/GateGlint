import { describe, it, expect, vi } from 'vitest';
import { createLocalAuthClient } from './client';

const respond = (status: number, body?: unknown) => vi.fn(async () => new Response(body === undefined ? null : JSON.stringify(body), { status }));

describe('createLocalAuthClient', () => {
  it('地址以 authBase 为准，带 cookie，JSON 请求体；没有请求体时不发 content-type', async () => {
    const f = respond(200, { ok: true });
    const c = createLocalAuthClient({ authBase: '/api/auth/', fetchImpl: f });
    await c.signIn({ email: 'a@example.com', password: 'p' });
    await c.disableAccount('a/b');
    const calls = f.mock.calls as unknown as [string, RequestInit][];
    expect(calls[0]![0]).toBe('/api/auth/local/login');
    expect(calls[0]![1]).toMatchObject({ method: 'POST', credentials: 'include', body: '{"email":"a@example.com","password":"p"}' });
    expect(calls[1]![0]).toBe('/api/auth/local/accounts/a%2Fb/disable');
    expect(new Headers(calls[1]![1].headers).get('content-type')).toBeNull();
  });
  it('一次性码只放在请求体里', async () => {
    const f = respond(200, { email: 'a@example.com', orgName: 'Acme', expiresAt: '' });
    await createLocalAuthClient({ fetchImpl: f }).inspectInvite('SECRET');
    const [url, init] = f.mock.calls[0] as unknown as [string, RequestInit];
    expect(url).toBe('/auth/local/invites/inspect');
    expect(init.body).toBe('{"code":"SECRET"}');
  });
  it('401 保留错误码且不跳转；网络故障为 ApiError(0)', async () => {
    const c = createLocalAuthClient({ fetchImpl: respond(401, { error: 'invalid_credentials' }) });
    await expect(c.signIn({ email: 'a', password: 'b' })).rejects.toMatchObject({ status: 401, body: { error: 'invalid_credentials' } });
    const down = createLocalAuthClient({ fetchImpl: vi.fn(async () => { throw new TypeError('down'); }) as unknown as typeof fetch });
    await expect(down.status()).rejects.toMatchObject({ status: 0 });
  });
});
