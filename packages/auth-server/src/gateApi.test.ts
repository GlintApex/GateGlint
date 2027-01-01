import { describe, it, expect } from 'vitest';
import { createGateApi, GateApiError } from './gateApi.js';

function fake(status: number, body: unknown) {
  const calls: { url: string; init: RequestInit }[] = [];
  const fetchImpl = (async (url: string, init: RequestInit) => {
    calls.push({ url, init });
    return new Response(body === undefined ? null : JSON.stringify(body), { status, headers: { 'content-type': 'application/json' } });
  }) as unknown as typeof fetch;
  return { calls, fetchImpl };
}

const base = { issuer: 'https://id.example.com', clientId: 'loca', clientSecret: 's3cret' };
const auth = `Basic ${Buffer.from('loca:s3cret').toString('base64')}`;

describe('gate api client', () => {
  it('listMembers', async () => {
    const f = fake(200, { members: [{ sub: 'u', email: 'a@example.com', name: 'A', picture: null, orgRole: 'member' }] });
    const api = createGateApi({ ...base, fetchImpl: f.fetchImpl });
    expect(await api.listMembers('org-1')).toHaveLength(1);
    expect(f.calls[0]!.url).toBe('https://id.example.com/api/v1/orgs/org-1/apps/loca/members');
    expect(new Headers(f.calls[0]!.init.headers).get('authorization')).toBe(auth);
  });
  it('invite / grantAccess 携带 actor', async () => {
    const f = fake(201, { inviteId: 'i', expiresAt: '2026-10-13T00:00:00.000Z' });
    const api = createGateApi({ ...base, fetchImpl: f.fetchImpl });
    expect(await api.invite('org-1', { email: 'n@example.com' }, 'actor-1')).toEqual({ inviteId: 'i', expiresAt: '2026-10-13T00:00:00.000Z' });
    const h = new Headers(f.calls[0]!.init.headers);
    expect(h.get('x-glint-actor')).toBe('actor-1');
    expect(JSON.parse(String(f.calls[0]!.init.body))).toEqual({ email: 'n@example.com', orgRole: 'member' });

    const g = fake(200, { ok: true });
    await createGateApi({ ...base, fetchImpl: g.fetchImpl }).grantAccess('org-1', 'u-1', 'actor-1');
    expect(g.calls[0]!.url).toBe('https://id.example.com/api/v1/orgs/org-1/apps/loca/access');
  });
  it('错误映射为 GateApiError（status + code）', async () => {
    const api = createGateApi({ ...base, fetchImpl: fake(403, { error: 'actor_forbidden' }).fetchImpl });
    await expect(api.grantAccess('o', 'u', 'a')).rejects.toMatchObject({ status: 403, code: 'actor_forbidden' });
    await expect(api.grantAccess('o', 'u', 'a')).rejects.toBeInstanceOf(GateApiError);
  });
  it('路径参数被编码', async () => {
    const f = fake(200, { members: [] });
    await createGateApi({ ...base, fetchImpl: f.fetchImpl }).listMembers('a/b');
    expect(f.calls[0]!.url).toContain('/orgs/a%2Fb/');
  });
  it('issuer 末尾斜杠被规范化', async () => {
    const f = fake(200, { members: [] });
    const api = createGateApi({ ...base, issuer: 'https://id.example.com/', fetchImpl: f.fetchImpl });
    await api.listMembers('org-1');
    expect(api.issuer).toBe('https://id.example.com');
    expect(f.calls[0]!.url).toBe('https://id.example.com/api/v1/orgs/org-1/apps/loca/members');
  });
  it('service：成员管理接口的路径、请求体与响应解析', async () => {
    const apps = fake(200, { orgId: 'o', apps: [{ appId: 'a', clientId: 'loca', name: 'Loca', iconUrl: null, launchUrl: 'https://l' }] });
    expect(await createGateApi({ ...base, fetchImpl: apps.fetchImpl }).service.listOrgApps('org-1')).toEqual([{ appId: 'a', clientId: 'loca', name: 'Loca', iconUrl: null, launchUrl: 'https://l' }]);
    expect(apps.calls[0]!.url).toBe('https://id.example.com/api/v1/service/orgs/org-1/apps');
    expect(new Headers(apps.calls[0]!.init.headers).get('authorization')).toBe(auth);

    const inv = fake(201, { inviteId: 'i', expiresAt: '2026-12-01T00:00:00.000Z' });
    expect(await createGateApi({ ...base, fetchImpl: inv.fetchImpl }).service.invite('org-1', { email: 'n@example.com', appIds: ['a'] })).toEqual({ inviteId: 'i', expiresAt: '2026-12-01T00:00:00.000Z' });
    expect(inv.calls[0]!.url).toBe('https://id.example.com/api/v1/service/orgs/org-1/invites');
    expect(JSON.parse(String(inv.calls[0]!.init.body))).toEqual({ email: 'n@example.com', orgRole: 'member', appIds: ['a'] });
    expect(new Headers(inv.calls[0]!.init.headers).get('x-glint-actor')).toBeNull();

    const acc = fake(200, { granted: false });
    expect(await createGateApi({ ...base, fetchImpl: acc.fetchImpl }).service.grantAccess('org-1', 'loca', 'u-1')).toBe(false);
    expect(acc.calls[0]!.url).toBe('https://id.example.com/api/v1/service/orgs/org-1/apps/loca/access');
    expect(JSON.parse(String(acc.calls[0]!.init.body))).toEqual({ sub: 'u-1' });

    const mem = fake(200, { orgId: 'o', members: [{ sub: 'u', email: 'a@example.com', name: 'A', picture: null, orgRole: 'member', joinedAt: '2026-01-01T00:00:00.000Z', apps: ['loca'] }] });
    expect((await createGateApi({ ...base, fetchImpl: mem.fetchImpl }).service.listMembers('org-1'))[0]!.apps).toEqual(['loca']);
    expect(mem.calls[0]!.url).toBe('https://id.example.com/api/v1/service/orgs/org-1/members');

    await expect(createGateApi({ ...base, fetchImpl: fake(422, { error: 'app_not_enabled' }).fetchImpl }).service.invite('o', { email: 'x@example.com', appIds: ['z'] })).rejects.toMatchObject({ status: 422, code: 'app_not_enabled' });
    await expect(createGateApi({ ...base, fetchImpl: fake(200, { nope: 1 }).fetchImpl }).service.listMembers('o')).rejects.toMatchObject({ status: 502, code: 'invalid_response' });
  });
  it('gateApiBase：管理 API 走内网基址（去掉末尾斜杠），issuer 不变；空白则回落 issuer', async () => {
    const f = fake(200, { members: [] });
    const api = createGateApi({ ...base, gateApiBase: 'http://gate-api:4100/', fetchImpl: f.fetchImpl });
    await api.listMembers('org-1');
    expect(f.calls[0]!.url).toBe('http://gate-api:4100/api/v1/orgs/org-1/apps/loca/members');
    expect(api.issuer).toBe('https://id.example.com');
    const g = fake(200, { members: [] });
    await createGateApi({ ...base, gateApiBase: '  ', fetchImpl: g.fetchImpl }).listMembers('org-1');
    expect(g.calls[0]!.url).toBe('https://id.example.com/api/v1/orgs/org-1/apps/loca/members');
  });
  it('每个请求带超时信号；超时或网络错误 → GateApiError(503, gate_unavailable)', async () => {
    const f = fake(200, { members: [] });
    await createGateApi({ ...base, fetchImpl: f.fetchImpl }).listMembers('o');
    expect(f.calls[0]!.init.signal).toBeInstanceOf(AbortSignal);

    const hang = ((_url: string, init: RequestInit) => new Promise((_res, rej) => init.signal!.addEventListener('abort', () => rej(init.signal!.reason)))) as unknown as typeof fetch;
    await expect(createGateApi({ ...base, fetchImpl: hang, timeoutMs: 20 }).listMembers('o')).rejects.toMatchObject({ status: 503, code: 'gate_unavailable' });
    const down = (async () => { throw new TypeError('fetch failed'); }) as unknown as typeof fetch;
    const err = await createGateApi({ ...base, fetchImpl: down }).listMembers('o').catch((e) => e);
    expect(err).toBeInstanceOf(GateApiError);
    expect(err).toMatchObject({ status: 503, code: 'gate_unavailable' });
  });
  it('2xx 但响应不是 JSON 或结构不符 → GateApiError(502, invalid_response)', async () => {
    const html = (async () => new Response('<html>proxy</html>', { status: 200, headers: { 'content-type': 'text/html' } })) as unknown as typeof fetch;
    await expect(createGateApi({ ...base, fetchImpl: html }).listMembers('o')).rejects.toMatchObject({ status: 502, code: 'invalid_response' });
    await expect(createGateApi({ ...base, fetchImpl: fake(200, { members: 'nope' }).fetchImpl }).listMembers('o')).rejects.toMatchObject({ status: 502, code: 'invalid_response' });
    await expect(createGateApi({ ...base, fetchImpl: fake(200, {}).fetchImpl }).listMembers('o')).rejects.toMatchObject({ status: 502, code: 'invalid_response' });
    await expect(createGateApi({ ...base, fetchImpl: fake(201, { inviteId: 1 }).fetchImpl }).invite('o', { email: 'n@example.com' }, 'a')).rejects.toMatchObject({ status: 502, code: 'invalid_response' });
    await expect(createGateApi({ ...base, fetchImpl: html }).grantAccess('o', 'u', 'a')).rejects.toMatchObject({ status: 502, code: 'invalid_response' });
  });
  it('非 2xx 且响应不是 JSON → 保留状态码，code 为 unknown_error', async () => {
    const bad = (async () => new Response('Bad Gateway', { status: 502 })) as unknown as typeof fetch;
    await expect(createGateApi({ ...base, fetchImpl: bad }).listMembers('o')).rejects.toMatchObject({ status: 502, code: 'unknown_error' });
  });
});
