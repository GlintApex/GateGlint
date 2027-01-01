import { describe, it, expect, beforeEach, afterEach, vi } from 'vitest';
import type { GlintOrgClaim } from '@glintapex/contracts';
import { createMockGate, type MockGate } from './testing/mockGate.js';
import { createMemoryPorts } from './testing/memoryPorts.js';
import { Browser } from './testing/browser.js';
import { createGlintAuth } from './core.js';
import { startDemoServer, freePort } from './test/demoServer.js';

const ORG = { id: '0192f3a4-5b6c-7d8e-9f01-000000000002', slug: 'acme', name: 'Acme' };
const ORG2 = { id: '0192f3a4-5b6c-7d8e-9f01-000000000003', slug: 'beta', name: 'Beta' };

describe('events & back-channel logout', () => {
  let gate: MockGate;
  let app: { baseUrl: string; close(): Promise<void> };
  let mem: ReturnType<typeof createMemoryPorts>;

  beforeEach(async () => {
    gate = await createMockGate();
    const port = await freePort();
    const baseUrl = `http://127.0.0.1:${port}`;
    gate.registerClient({ clientId: 'demo', clientSecret: 'demo-secret', redirectUris: [`${baseUrl}/auth/callback`], backchannelLogoutUri: `${baseUrl}/auth/backchannel-logout` });
    mem = createMemoryPorts();
    const auth = createGlintAuth({ issuer: gate.issuer, clientId: 'demo', clientSecret: 'demo-secret', baseUrl, eventsSecret: 'ev-secret', allowInsecureIssuer: true, ports: mem.ports });
    app = await startDemoServer(auth, port);
  });
  afterEach(async () => { await app.close(); await gate.close(); });

  async function loggedIn(orgs: GlintOrgClaim[] = [ORG]) {
    const user = gate.addUser({ email: `u${Math.random()}@example.com`, orgs });
    const b = new Browser();
    await b.follow(`${app.baseUrl}/auth/login?login_hint=${encodeURIComponent(user.email)}`);
    return { user, b, userId: [...mem.users.values()].find((u) => u.sub === user.sub)!.id };
  }
  const events = `/auth/events`;

  it('签名错误 401；issuer 不符或格式错误 400', async () => {
    const { user } = await loggedIn();
    expect(await gate.sendEvent(app.baseUrl + events, 'wrong-secret', { type: 'user.disabled', data: { sub: user.sub } })).toBe(401);
    expect(await gate.sendEvent(app.baseUrl + events, 'ev-secret', { type: 'user.disabled', data: { sub: user.sub } }, { issuer: 'https://other.example.com' })).toBe(400);
    expect(await gate.sendEvent(app.baseUrl + events, 'ev-secret', { type: 'user.disabled', data: {} } as never)).toBe(400);
  });

  it('user.disabled：会话删除、PAT 失效、可重复投递；user.enabled 恢复', async () => {
    const { user, b, userId } = await loggedIn();
    mem.pats.set('pat-1', userId);
    const id = '0192f3a4-5b6c-7d8e-9f01-0000000000ee';
    expect(await gate.sendEvent(app.baseUrl + events, 'ev-secret', { type: 'user.disabled', data: { sub: user.sub } }, { id })).toBe(204);
    expect(await gate.sendEvent(app.baseUrl + events, 'ev-secret', { type: 'user.disabled', data: { sub: user.sub } }, { id })).toBe(204);
    expect((await b.get(`${app.baseUrl}/api/whoami`)).status).toBe(401);
    expect((await fetch(`${app.baseUrl}/api/whoami`, { headers: { authorization: 'ApiKey pat-1' } })).status).toBe(401);
    expect(mem.sessions.size).toBe(0);
    expect(await gate.sendEvent(app.baseUrl + events, 'ev-secret', { type: 'user.enabled', data: { sub: user.sub } })).toBe(204);
    expect((await fetch(`${app.baseUrl}/api/whoami`, { headers: { authorization: 'ApiKey pat-1' } })).status).toBe(200);
  });

  it('app_access.revoked：移除一个 Org 时保留会话；移除最后一个 Org 时删除会话', async () => {
    const { user, b } = await loggedIn([ORG, ORG2]);
    expect(await gate.sendEvent(app.baseUrl + events, 'ev-secret', { type: 'app_access.revoked', data: { sub: user.sub, orgId: ORG.id } })).toBe(204);
    const p = await (await b.get(`${app.baseUrl}/api/whoami`)).json();
    expect(p.orgIds).toHaveLength(1);
    expect(await gate.sendEvent(app.baseUrl + events, 'ev-secret', { type: 'app_access.revoked', data: { sub: user.sub, orgId: ORG2.id } })).toBe(204);
    expect((await b.get(`${app.baseUrl}/api/whoami`)).status).toBe(401);
  });

  it('org_member.role_changed：更新已有开通的本地角色；未开通的组织不新增；newRole=null 忽略（撤销另经 app_access.revoked）', async () => {
    const { user } = await loggedIn([ORG]);
    const local = (await mem.ports.users.findUserId(gate.issuer, user.sub))!;
    const localOrg = (await mem.ports.users.findOrgId(gate.issuer, ORG.id))!;
    const send = (data: { orgId: string; oldRole: string; newRole: string | null }) => gate.sendEvent(app.baseUrl + events, 'ev-secret', { type: 'org_member.role_changed', data: { sub: user.sub, ...data } } as never);
    expect(await send({ orgId: ORG.id, oldRole: 'member', newRole: 'admin' })).toBe(204);
    expect((await mem.ports.access.roles!(local))[localOrg]).toBe('admin');
    expect(await send({ orgId: ORG2.id, oldRole: 'member', newRole: 'admin' })).toBe(204);
    expect(await mem.ports.access.list(local)).toEqual([localOrg]);
    expect(await send({ orgId: ORG.id, oldRole: 'admin', newRole: null })).toBe(204);
    expect(await mem.ports.access.list(local)).toEqual([localOrg]);
  });

  it('user.credentials_changed：下线该用户全部会话（不禁用用户），之后可重新登录', async () => {
    const { user, b } = await loggedIn();
    expect(await gate.sendEvent(app.baseUrl + events, 'ev-secret', { type: 'user.credentials_changed', data: { sub: user.sub, reason: 'password_reset' } })).toBe(204);
    expect((await b.get(`${app.baseUrl}/api/whoami`)).status).toBe(401);
    expect(mem.sessions.size).toBe(0);
    const local = await mem.ports.users.findUserId(gate.issuer, user.sub);
    expect((await mem.ports.users.getUser(local!))?.disabled).toBe(false);
  });

  it('allowNoOrg：app_access.revoked 移除最后一个 Org 时不删除会话（与登录/认证规则一致）', async () => {
    await app.close();
    const port = await freePort();
    const baseUrl = `http://127.0.0.1:${port}`;
    gate.registerClient({ clientId: 'demo', clientSecret: 'demo-secret', redirectUris: [`${baseUrl}/auth/callback`], backchannelLogoutUri: `${baseUrl}/auth/backchannel-logout` });
    const onDeprovisioned = vi.fn();
    const auth = createGlintAuth({ issuer: gate.issuer, clientId: 'demo', clientSecret: 'demo-secret', baseUrl, eventsSecret: 'ev-secret', allowInsecureIssuer: true, allowNoOrg: true, ports: { ...mem.ports, onDeprovisioned } });
    app = await startDemoServer(auth, port);
    const { user, b } = await loggedIn([ORG]);
    expect(await gate.sendEvent(app.baseUrl + events, 'ev-secret', { type: 'app_access.revoked', data: { sub: user.sub, orgId: ORG.id } })).toBe(204);
    const p = await b.get(`${app.baseUrl}/api/whoami`);
    expect(p.status).toBe(200);
    expect((await p.json()).orgIds).toEqual([]);
    expect(mem.sessions.size).toBe(1);
    expect(onDeprovisioned).not.toHaveBeenCalled();
  });

  it('org.deleted：已同步的组织调用可选 ports.users.deleteOrg；未同步的组织 / 未实现该端口时忽略', async () => {
    await app.close();
    const port = await freePort();
    const baseUrl = `http://127.0.0.1:${port}`;
    gate.registerClient({ clientId: 'demo', clientSecret: 'demo-secret', redirectUris: [`${baseUrl}/auth/callback`], backchannelLogoutUri: `${baseUrl}/auth/backchannel-logout` });
    const deleteOrg = vi.fn(async () => {});
    const auth = createGlintAuth({ issuer: gate.issuer, clientId: 'demo', clientSecret: 'demo-secret', baseUrl, eventsSecret: 'ev-secret', allowInsecureIssuer: true, ports: { ...mem.ports, users: { ...mem.ports.users, deleteOrg } } });
    app = await startDemoServer(auth, port);
    await loggedIn([ORG]);
    const localOrgId = await mem.ports.users.findOrgId(gate.issuer, ORG.id);
    expect(await gate.sendEvent(app.baseUrl + events, 'ev-secret', { type: 'org.deleted', data: { orgId: ORG.id } })).toBe(204);
    expect(deleteOrg).toHaveBeenCalledWith({ issuer: gate.issuer, gateOrgId: ORG.id, localOrgId });
    expect(await gate.sendEvent(app.baseUrl + events, 'ev-secret', { type: 'org.deleted', data: { orgId: '0192f3a4-5b6c-7d8e-9f01-0000000000ee' } })).toBe(204);
    expect(deleteOrg).toHaveBeenCalledTimes(1);
  });

  it('app_access.granted / user.updated / org.updated；未知用户的事件被忽略', async () => {
    const { user, b } = await loggedIn();
    expect(await gate.sendEvent(app.baseUrl + events, 'ev-secret', { type: 'app_access.granted', data: { sub: user.sub, org: ORG2 } })).toBe(204);
    expect(await gate.sendEvent(app.baseUrl + events, 'ev-secret', { type: 'user.updated', data: { sub: user.sub, email: 'new@example.com', name: 'New', picture: null } })).toBe(204);
    expect(await gate.sendEvent(app.baseUrl + events, 'ev-secret', { type: 'org.updated', data: { org: { ...ORG, name: 'Acme Renamed' } } })).toBe(204);
    expect(await gate.sendEvent(app.baseUrl + events, 'ev-secret', { type: 'user.disabled', data: { sub: '0192f3a4-5b6c-7d8e-9f01-0000000000ff' } })).toBe(204);
    const me = await (await b.get(`${app.baseUrl}/auth/me`)).json();
    expect(me.user).toMatchObject({ email: 'new@example.com', name: 'New' });
    expect(me.orgs.map((o: { name: string }) => o.name).sort()).toEqual(['Acme Renamed', 'Beta']);
  });

  it('org.updated：logo 设置与清除（null）；app_access.granted 重复开通不清空既有 role', async () => {
    const { user, b } = await loggedIn([{ ...ORG, role: 'admin', logo: 'https://gate.example.com/l.webp' }]);
    const send = (event: any) => gate.sendEvent(app.baseUrl + events, 'ev-secret', event);
    const first = async () => (await (await b.get(`${app.baseUrl}/auth/me`)).json()).orgs[0];
    expect(await first()).toMatchObject({ role: 'admin', logo: 'https://gate.example.com/l.webp' });
    expect(await send({ type: 'org.updated', data: { org: { ...ORG, logo: null } } })).toBe(204);
    expect(await first()).not.toHaveProperty('logo');
    expect(await send({ type: 'org.updated', data: { org: { ...ORG, logo: 'https://gate.example.com/n.webp' } } })).toBe(204);
    expect((await first()).logo).toBe('https://gate.example.com/n.webp');
    expect(await send({ type: 'app_access.granted', data: { sub: user.sub, org: ORG } })).toBe(204);
    expect((await first()).role).toBe('admin');
  });

  it('I2：app_access.granted 的 logo——字段缺失不改、null 清除、字符串更新', async () => {
    const { user, b } = await loggedIn([{ ...ORG, logo: 'https://gate.example.com/l.webp' }]);
    const send = (event: any) => gate.sendEvent(app.baseUrl + events, 'ev-secret', event);
    const first = async () => (await (await b.get(`${app.baseUrl}/auth/me`)).json()).orgs[0];
    // 旧版 Gate 的 granted 不带 logo：保留已存 logo
    expect(await send({ type: 'app_access.granted', data: { sub: user.sub, org: ORG } })).toBe(204);
    expect((await first()).logo).toBe('https://gate.example.com/l.webp');
    expect(await send({ type: 'app_access.granted', data: { sub: user.sub, org: { ...ORG, logo: 'https://gate.example.com/n.webp' } } })).toBe(204);
    expect((await first()).logo).toBe('https://gate.example.com/n.webp');
    expect(await send({ type: 'app_access.granted', data: { sub: user.sub, org: { ...ORG, logo: null } } })).toBe(204);
    expect(await first()).not.toHaveProperty('logo');
  });

  it('I2：org.updated 不带 logo 字段时保留已存 logo', async () => {
    const { b } = await loggedIn([{ ...ORG, logo: 'https://gate.example.com/l.webp' }]);
    expect(await gate.sendEvent(app.baseUrl + events, 'ev-secret', { type: 'org.updated', data: { org: { ...ORG, name: 'Renamed' } } })).toBe(204);
    expect((await (await b.get(`${app.baseUrl}/auth/me`)).json()).orgs[0]).toMatchObject({ name: 'Renamed', logo: 'https://gate.example.com/l.webp' });
  });

  it('back-channel logout：按 sid 删除会话；带 nonce、错误 audience 或缺少 events 的 token 被拒', async () => {
    const { b } = await loggedIn();
    const sid = [...mem.sessions.values()][0]!.gateSid!;
    const post = (token: string) => fetch(`${app.baseUrl}/auth/backchannel-logout`, { method: 'POST', headers: { 'content-type': 'application/x-www-form-urlencoded' }, body: new URLSearchParams({ logout_token: token }) });
    expect((await post(await gate.signLogoutToken({ aud: 'demo', sid, nonce: 'n' }))).status).toBe(400);
    expect((await post(await gate.signLogoutToken({ aud: 'other', sid }))).status).toBe(400);
    expect((await post('not-a-jwt')).status).toBe(400);
    expect((await post(await gate.signLogoutToken({ aud: 'demo', sid }))).status).toBe(200);
    expect((await b.get(`${app.baseUrl}/api/whoami`)).status).toBe(401);
  });

  it('未知事件类型（已签名、issuer 正确）→ 204 并告警，避免阻塞 Gate 的有序投递', async () => {
    const warn = vi.spyOn(console, 'warn').mockImplementation(() => {});
    expect(await gate.sendEvent(app.baseUrl + events, 'ev-secret', { type: 'org.archived', data: { orgId: ORG.id } } as never)).toBe(204);
    expect(warn).toHaveBeenCalledWith('[glint-auth] ignoring unknown event type', 'org.archived');
    // 未知类型但 issuer 不符仍是 400；签名错误仍是 401
    expect(await gate.sendEvent(app.baseUrl + events, 'ev-secret', { type: 'org.archived', data: {} } as never, { issuer: 'https://other.example.com' })).toBe(400);
    expect(await gate.sendEvent(app.baseUrl + events, 'wrong', { type: 'org.archived', data: {} } as never)).toBe(401);
    warn.mockRestore();
  });

  it('撤销最后一个开通后 PAT 也失效', async () => {
    const { user, userId } = await loggedIn();
    mem.pats.set('pat-1', userId);
    expect((await fetch(`${app.baseUrl}/api/whoami`, { headers: { authorization: 'ApiKey pat-1' } })).status).toBe(200);
    expect(await gate.sendEvent(app.baseUrl + events, 'ev-secret', { type: 'app_access.revoked', data: { sub: user.sub, orgId: ORG.id } })).toBe(204);
    expect((await fetch(`${app.baseUrl}/api/whoami`, { headers: { authorization: 'ApiKey pat-1' } })).status).toBe(401);
  });

  it('back-channel logout：只有 sub 的 token 删除该用户全部会话；错误 issuer → 400', async () => {
    const { user, b } = await loggedIn();
    const post = (token: string) => fetch(`${app.baseUrl}/auth/backchannel-logout`, { method: 'POST', headers: { 'content-type': 'application/x-www-form-urlencoded' }, body: new URLSearchParams({ logout_token: token }) });
    expect((await post(await gate.signLogoutToken({ aud: 'demo', sub: user.sub, iss: 'https://other.example.com' }))).status).toBe(400);
    expect((await b.get(`${app.baseUrl}/api/whoami`)).status).toBe(200);
    expect((await post(await gate.signLogoutToken({ aud: 'demo', sub: user.sub }))).status).toBe(200);
    expect(mem.sessions.size).toBe(0);
    expect((await b.get(`${app.baseUrl}/api/whoami`)).status).toBe(401);
  });

  it('user.updated 不会让已禁用用户复活，但资料仍被更新', async () => {
    const { user, b, userId } = await loggedIn();
    mem.pats.set('pat-1', userId);
    expect(await gate.sendEvent(app.baseUrl + events, 'ev-secret', { type: 'user.disabled', data: { sub: user.sub } })).toBe(204);
    expect(await gate.sendEvent(app.baseUrl + events, 'ev-secret', { type: 'user.updated', data: { sub: user.sub, email: 'upd@example.com', name: 'Upd', picture: null } })).toBe(204);
    expect((await fetch(`${app.baseUrl}/api/whoami`, { headers: { authorization: 'ApiKey pat-1' } })).status).toBe(401);
    expect((await b.get(`${app.baseUrl}/api/whoami`)).status).toBe(401);
    expect(mem.users.get(userId)).toMatchObject({ email: 'upd@example.com', name: 'Upd', disabled: true });
  });

  it('back-channel logout：存储层故障返回 503 而非 400', async () => {
    await loggedIn();
    const sid = [...mem.sessions.values()][0]!.gateSid!;
    mem.ports.sessions.deleteByGateSid = async () => { throw new Error('db down'); };
    const res = await fetch(`${app.baseUrl}/auth/backchannel-logout`, { method: 'POST', headers: { 'content-type': 'application/x-www-form-urlencoded' }, body: new URLSearchParams({ logout_token: await gate.signLogoutToken({ aud: 'demo', sid }) }) });
    expect(res.status).toBe(503);
    expect(res.headers.get('cache-control')).toBe('no-store');
  });
});
