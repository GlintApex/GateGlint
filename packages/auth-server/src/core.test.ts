import { describe, it, expect, vi, afterEach } from 'vitest';
import { sha256 } from '@glintapex/contracts';
import { createMockGate, type MockGate } from './testing/mockGate.js';
import { createMemoryPorts } from './testing/memoryPorts.js';
import { Browser } from './testing/browser.js';
import { createGlintAuth, SESSION_TTL_SEC, type GlintAuth } from './core.js';
import { startDemoServer, freePort } from './test/demoServer.js';

const ORG = { id: '0192f3a4-5b6c-7d8e-9f01-000000000002', slug: 'acme', name: 'Acme' };

describe('core', () => {
  let gate: MockGate;
  let app: { baseUrl: string; close(): Promise<void> };
  let mem: ReturnType<typeof createMemoryPorts>;
  let auth: GlintAuth;
  let now: Date;

  async function setup(over: Partial<Parameters<typeof createGlintAuth>[0]> = {}) {
    gate = await createMockGate();
    const port = await freePort();
    const baseUrl = `http://127.0.0.1:${port}`;
    gate.registerClient({ clientId: 'demo', clientSecret: 'demo-secret', redirectUris: [`${baseUrl}/auth/callback`], postLogoutRedirectUris: [`${baseUrl}/`] });
    mem = createMemoryPorts();
    now = new Date();
    auth = createGlintAuth({ issuer: gate.issuer, clientId: 'demo', clientSecret: 'demo-secret', baseUrl, postLogoutRedirectUri: `${baseUrl}/`, allowInsecureIssuer: true, ports: mem.ports, now: () => now, ...over });
    app = await startDemoServer(auth, port);
  }
  afterEach(async () => { await app?.close(); await gate?.close(); });

  /** 走完整登录：返回最终落地 URL 与浏览器 */
  async function login(email: string, query = 'returnTo=/projects/1') {
    const b = new Browser();
    const { url, res } = await b.follow(`${app.baseUrl}/auth/login?${query}&login_hint=${encodeURIComponent(email)}`);
    return { b, url, res };
  }

  it('静默尝试失败后自动转交互登录，落回 returnTo；同步影子用户、Org 与开通', async () => {
    await setup();
    const user = gate.addUser({ email: 'a@example.com', name: 'Alice', orgs: [ORG] });
    const { b, url } = await login('a@example.com');
    expect(url.toString()).toBe(`${app.baseUrl}/projects/1`);

    const me = await (await b.get(`${app.baseUrl}/auth/me`)).json();
    expect(me).toMatchObject({ user: { glintId: user.sub, email: 'a@example.com', name: 'Alice', picture: null }, orgs: [{ gateOrgId: ORG.id, name: 'Acme' }] });
    const p = await (await b.get(`${app.baseUrl}/api/whoami`)).json();
    expect(p).toMatchObject({ glintId: user.sub, issuer: gate.issuer, via: 'session', orgIds: [me.orgs[0].id] });
  });

  it('会话 cookie：HttpOnly、SameSite=Lax、12 小时；存储层只存哈希', async () => {
    await setup();
    gate.addUser({ email: 'a@example.com', orgs: [ORG] });
    const b = new Browser();
    // 停在带 code 的回调地址（静默尝试的 error 回调会被继续跟随）
    const { url } = await b.follow(`${app.baseUrl}/auth/login?login_hint=a@example.com`, {
      stopAt: (u) => u.origin === app.baseUrl && u.pathname === '/auth/callback' && u.searchParams.has('code'),
    });
    const res = await b.get(url.toString());
    const sc = res.headers.getSetCookie().find((c) => c.startsWith('glint_session='))!;
    expect(sc).toMatch(new RegExp(`Max-Age=${SESSION_TTL_SEC}; HttpOnly; SameSite=Lax`));
    const token = sc.split(';')[0]!.split('=')[1]!;
    expect(mem.sessions.has(token)).toBe(false);
    expect(mem.sessions.has(sha256(token))).toBe(true);
    // principal 暴露当前会话 id（sha256(token)），供调用方保留当前会话
    const p = await (await b.get(`${app.baseUrl}/api/whoami`)).json();
    expect(p.sessionId).toBe(sha256(token));
  });

  it('开放重定向被拦截', async () => {
    await setup();
    gate.addUser({ email: 'a@example.com', orgs: [ORG] });
    const { url } = await login('a@example.com', `returnTo=${encodeURIComponent('//evil.example.com/x')}`);
    expect(url.toString()).toBe(`${app.baseUrl}/`);
  });

  it('会话 12 小时后失效', async () => {
    await setup();
    gate.addUser({ email: 'a@example.com', orgs: [ORG] });
    const { b } = await login('a@example.com');
    now = new Date(now.getTime() + SESSION_TTL_SEC * 1000 + 1);
    expect((await b.get(`${app.baseUrl}/api/whoami`)).status).toBe(401);
    expect(mem.sessions.size).toBe(0);
  });

  it('影子用户被禁用后会话立即失效；PAT 同理', async () => {
    await setup();
    gate.addUser({ email: 'a@example.com', orgs: [ORG] });
    const { b } = await login('a@example.com');
    const userId = [...mem.users.keys()][0]!;
    mem.pats.set('pat-1', userId);
    expect((await fetch(`${app.baseUrl}/api/whoami`, { headers: { authorization: 'ApiKey pat-1' } })).status).toBe(200);
    expect((await (await fetch(`${app.baseUrl}/api/whoami`, { headers: { authorization: 'Bearer pat-1' } })).json()).via).toBe('pat');
    await mem.ports.users.setDisabled(userId, true);
    expect((await b.get(`${app.baseUrl}/api/whoami`)).status).toBe(401);
    expect((await fetch(`${app.baseUrl}/api/whoami`, { headers: { authorization: 'ApiKey pat-1' } })).status).toBe(401);
  });

  it('IdP 不提供 glint_orgs：使用 defaultOrg；也没有 defaultOrg 则 403', async () => {
    await setup({ defaultOrg: { id: 'local-default', slug: 'default', name: 'Default' } });
    gate.addUser({ email: 'a@example.com', orgs: null });
    const ok = await login('a@example.com');
    expect((await (await ok.b.get(`${app.baseUrl}/auth/me`)).json()).orgs).toEqual([expect.objectContaining({ gateOrgId: 'local-default' })]);
    await app.close(); await gate.close();

    await setup();
    gate.addUser({ email: 'b@example.com', orgs: null });
    const denied = await login('b@example.com');
    expect(denied.res.status).toBe(403);
  });

  it('glint_orgs 为空：默认 403；allowNoOrg 时登录成功，principal 与 /auth/me 的 orgs 为空', async () => {
    await setup();
    gate.addUser({ email: 'a@example.com', orgs: [] });
    expect((await login('a@example.com')).res.status).toBe(403);
    await app.close(); await gate.close();

    await setup({ allowNoOrg: true });
    gate.addUser({ email: 'b@example.com', orgs: [] });
    const ok = await login('b@example.com');
    expect(ok.res.status).toBe(200);
    expect(await (await ok.b.get(`${app.baseUrl}/auth/me`)).json()).toMatchObject({ user: { email: 'b@example.com' }, orgs: [] });
    expect(await (await ok.b.get(`${app.baseUrl}/api/whoami`)).json()).toMatchObject({ via: 'session', orgIds: [] });
  });

  it('allowNoOrg：Org 被全部撤销后会话仍有效（仍会拒绝已禁用用户）', async () => {
    await setup({ allowNoOrg: true });
    gate.addUser({ email: 'a@example.com', orgs: [ORG] });
    const { b } = await login('a@example.com');
    const userId = [...mem.users.keys()][0]!;
    await mem.ports.access.replace(userId, []);
    expect((await b.get(`${app.baseUrl}/api/whoami`)).status).toBe(200);
    await mem.ports.users.setDisabled(userId, true);
    expect((await b.get(`${app.baseUrl}/api/whoami`)).status).toBe(401);
  });

  it('用户取消（access_denied）→ 显示可重试页面，不再跳转', async () => {
    await setup();
    // 模拟 IdP 带错误回跳：先发起交互式 login 拿到 tx cookie，再访问带 error 的 callback
    const br = new Browser();
    const start = await br.get(`${app.baseUrl}/auth/login?interactive=1`);
    const state = new URL(start.headers.get('location')!).searchParams.get('state')!;
    const res = await br.get(`${app.baseUrl}/auth/callback?error=access_denied&state=${state}`);
    expect(res.status).toBe(401);
    expect(res.headers.get('location')).toBeNull();
    expect(await res.text()).toContain('/auth/login?interactive=1');
  });

  it('缺少或伪造的 tx cookie → 400', async () => {
    await setup();
    const res = await fetch(`${app.baseUrl}/auth/callback?code=x&state=y`, { redirect: 'manual' });
    expect(res.status).toBe(400);
  });

  it('logout：删除会话、清 cookie、返回 Gate 登出地址', async () => {
    await setup();
    gate.addUser({ email: 'a@example.com', orgs: [ORG] });
    const { b } = await login('a@example.com');
    const res = await b.post(`${app.baseUrl}/auth/logout`);
    const body = await res.json();
    expect(body.endSessionUrl).toContain(`${gate.issuer}/oidc/session/end`);
    expect(body.endSessionUrl).toContain('client_id=demo');
    expect(mem.sessions.size).toBe(0);
    expect((await b.get(`${app.baseUrl}/api/whoami`)).status).toBe(401);
  });

  it('logout：会话里保存的 ID Token 作为 id_token_hint，连同 post_logout_redirect_uri 发给 Gate；cookie 不含 ID Token', async () => {
    await setup();
    gate.addUser({ email: 'h@example.com', orgs: [ORG] });
    const { b } = await login('h@example.com');
    const stored = [...mem.sessions.values()][0]!;
    expect(stored.idToken).toMatch(/^[\w-]+\.[\w-]+\.[\w-]+$/);
    expect(b.cookieHeader(app.baseUrl)).not.toContain(stored.idToken!);
    const u = new URL((await (await b.post(`${app.baseUrl}/auth/logout`)).json()).endSessionUrl);
    expect(u.searchParams.get('id_token_hint')).toBe(stored.idToken);
    expect(u.searchParams.get('post_logout_redirect_uri')).toBe(`${app.baseUrl}/`);
    expect(u.searchParams.get('client_id')).toBe('demo');
  });

  it('logout：会话里没有 ID Token（store 未持久化）或无会话 → 不带 id_token_hint', async () => {
    await setup();
    gate.addUser({ email: 'n@example.com', orgs: [ORG] });
    const { b } = await login('n@example.com');
    for (const s of mem.sessions.values()) delete s.idToken;
    const u = new URL((await (await b.post(`${app.baseUrl}/auth/logout`)).json()).endSessionUrl);
    expect(u.searchParams.has('id_token_hint')).toBe(false);
    expect(u.searchParams.get('post_logout_redirect_uri')).toBe(`${app.baseUrl}/`);
    const anon = new URL((await (await new Browser().post(`${app.baseUrl}/auth/logout`)).json()).endSessionUrl);
    expect(anon.searchParams.has('id_token_hint')).toBe(false);
  });

  it('gateApiBase：auth.gate 的管理 API 调用走 gateApiBase，OIDC 登录仍走 issuer', async () => {
    const urls: string[] = [];
    const fetchImpl = (async (u: string | URL, init?: RequestInit) => { urls.push(String(u)); return fetch(String(u).replace('http://gate-internal.test', gate.issuer), init); }) as unknown as typeof fetch;
    await setup({ gateApiBase: 'http://gate-internal.test', fetchImpl });
    gate.addUser({ email: 'g@example.com', orgs: [ORG] });
    await login('g@example.com');
    await auth.gate.listMembers(ORG.id).catch(() => undefined);
    expect(urls.some((u) => u.startsWith('http://gate-internal.test/api/v1/orgs/'))).toBe(true);
    expect(urls.every((u) => !u.startsWith('http://gate-internal.test/oidc') && !u.startsWith('http://gate-internal.test/.well-known'))).toBe(true);
  });

  it('Gate 不可用时返回 503；Gate 恢复后无需重启 App 即可登录（失败不被缓存）', async () => {
    const gatePort = await freePort();
    mem = createMemoryPorts();
    auth = createGlintAuth({ issuer: `http://127.0.0.1:${gatePort}`, clientId: 'demo', clientSecret: 's', baseUrl: `http://127.0.0.1:${await freePort()}`, allowInsecureIssuer: true, ports: mem.ports });
    expect((await auth.login({})).status).toBe(503);
    gate = await createMockGate({ port: gatePort });
    expect((await auth.login({})).status).toBe(302);
  });

  it('PAT 优先级：未命中回落 cookie；scheme 大小写不敏感；命中的 PAT 优先于 cookie', async () => {
    await setup();
    gate.addUser({ email: 'a@example.com', orgs: [ORG] });
    const { b } = await login('a@example.com');
    const userId = [...mem.users.keys()][0]!;
    mem.pats.set('pat-1', userId);
    const r = await fetch(`${app.baseUrl}/api/whoami`, { headers: { authorization: 'Bearer garbage', cookie: b.cookieHeader(app.baseUrl) } });
    expect((await r.json()).via).toBe('session');
    expect((await fetch(`${app.baseUrl}/api/whoami`, { headers: { authorization: 'apikey pat-1' } })).status).toBe(200);
    const w = await fetch(`${app.baseUrl}/api/whoami`, { headers: { authorization: 'Bearer pat-1', cookie: b.cookieHeader(app.baseUrl) } });
    expect((await w.json()).via).toBe('pat');
  });

  it('换码时 Gate 不可达 → 503', async () => {
    await setup();
    const warn = vi.spyOn(console, 'warn').mockImplementation(() => {});
    const br = new Browser();
    const start = await br.get(`${app.baseUrl}/auth/login?interactive=1`);
    const state = new URL(start.headers.get('location')!).searchParams.get('state')!;
    await gate.close();
    const res = await br.get(`${app.baseUrl}/auth/callback?code=abc&state=${state}&iss=${encodeURIComponent(gate.issuer)}`);
    expect(res.status).toBe(503);
    warn.mockRestore();
  });

  /** 发起一次交互式登录，返回跳往 Gate 的地址与 state */
  async function startLogin(b: Browser, query = '') {
    const res = await b.get(`${app.baseUrl}/auth/login?interactive=1${query}`);
    const location = res.headers.get('location')!;
    return { location, state: new URL(location).searchParams.get('state')! };
  }

  it('多标签页：同一浏览器先后发起两次登录，先完成的第一次仍成功；只清除对应的 tx cookie', async () => {
    await setup();
    gate.addUser({ email: 'a@example.com', orgs: [ORG] });
    const b = new Browser();
    const first = await startLogin(b, '&login_hint=a@example.com&returnTo=/one');
    const second = await startLogin(b, '&login_hint=a@example.com&returnTo=/two');
    expect(first.state).not.toBe(second.state);
    expect((await b.follow(first.location)).url.pathname).toBe('/one');
    expect((await b.follow(second.location)).url.pathname).toBe('/two');
  });

  it('screen=signup：直接交互（不带 prompt=none），授权 URL 带 screen_hint=signup', async () => {
    await setup();
    const res = await fetch(`${app.baseUrl}/auth/login?screen=signup&returnTo=/onboarding`, { redirect: 'manual' });
    const u = new URL(res.headers.get('location')!);
    expect(u.searchParams.get('screen_hint')).toBe('signup');
    expect(u.searchParams.has('prompt')).toBe(false);
  });

  it('screen 取其他值被忽略：无 screen_hint，仍先静默', async () => {
    await setup();
    const res = await fetch(`${app.baseUrl}/auth/login?screen=foo`, { redirect: 'manual' });
    const u = new URL(res.headers.get('location')!);
    expect(u.searchParams.has('screen_hint')).toBe(false);
    expect(u.searchParams.get('prompt')).toBe('none');
  });

  it('glint_attr 合规时原样加到授权 URL；字符集不符或超长则丢弃（0.10.0）', async () => {
    await setup();
    const attr = Buffer.from(JSON.stringify({ v: 1, aid: 'A'.repeat(22) })).toString('base64url');
    const ok = new URL((await fetch(`${app.baseUrl}/auth/login?screen=signup&glint_attr=${attr}`, { redirect: 'manual' })).headers.get('location')!);
    expect(ok.searchParams.get('glint_attr')).toBe(attr);
    for (const bad of ['a%2Bb', 'x'.repeat(1501)]) {
      const u = new URL((await fetch(`${app.baseUrl}/auth/login?screen=signup&glint_attr=${bad}`, { redirect: 'manual' })).headers.get('location')!);
      expect(u.searchParams.has('glint_attr')).toBe(false);
    }
  });

  it('screen=signup 写入事务：交互重试链接保留 screen=signup', async () => {
    await setup();
    const b = new Browser();
    // interactive=1 + screen=signup 的 tx；模拟 Gate 回 login_required（非静默时不会自动重试，但若重试需保留 screen）
    const start = await b.get(`${app.baseUrl}/auth/login?screen=signup&interactive=1`);
    const u = new URL(start.headers.get('location')!);
    expect(u.searchParams.get('screen_hint')).toBe('signup');
    const state = u.searchParams.get('state')!;
    const cb = await b.get(`${app.baseUrl}/auth/callback?error=login_required&state=${state}`);
    // 非静默事务遇到 login_required 显示可重试页面；重试链接携带 screen=signup
    expect(cb.status).toBe(401);
    expect(await cb.text()).toContain('screen=signup');
  });

  it('tx cookie 按 state 命名，Path 为 /auth', async () => {
    await setup();
    const res = await fetch(`${app.baseUrl}/auth/login?interactive=1`, { redirect: 'manual' });
    const state = new URL(res.headers.get('location')!).searchParams.get('state')!;
    const sc = res.headers.getSetCookie()[0]!;
    expect(sc.startsWith(`glint_tx_${state.slice(0, 16)}=`)).toBe(true);
    expect(sc).toContain('Path=/auth;');
  });

  it('篡改的 state（与 tx 不符）→ 400', async () => {
    await setup();
    const b = new Browser();
    await startLogin(b);
    const res = await b.get(`${app.baseUrl}/auth/callback?code=x&state=tampered-state-value`);
    expect(res.status).toBe(400);
  });

  it('tx cookie 重放：成功回调后再用同一 tx 回调 → 400', async () => {
    await setup();
    gate.addUser({ email: 'a@example.com', orgs: [ORG] });
    const b = new Browser();
    const { url } = await b.follow(`${app.baseUrl}/auth/login?login_hint=a@example.com`, {
      stopAt: (u) => u.origin === app.baseUrl && u.pathname === '/auth/callback' && u.searchParams.has('code'),
    });
    const txCookie = b.cookieHeader(app.baseUrl, '/auth/callback');
    expect(txCookie).toMatch(/^glint_tx_/);
    expect((await b.get(url.toString())).status).toBe(302);
    const warn = vi.spyOn(console, 'warn').mockImplementation(() => {});
    const replay = await fetch(url, { redirect: 'manual', headers: { cookie: txCookie } });
    expect(replay.status).toBe(400);
    // 授权码已被使用：Gate 拒绝换码
    expect(warn).toHaveBeenCalledWith('[glint-auth] code exchange failed:', expect.any(String), expect.any(String));
    warn.mockRestore();
  });

  it('account_selection_required 属于白名单错误，原样显示', async () => {
    await setup();
    const b = new Browser();
    const { state } = await startLogin(b);
    const res = await b.get(`${app.baseUrl}/auth/callback?error=account_selection_required&state=${state}`);
    expect(res.status).toBe(401);
    expect(await res.text()).toContain('(account_selection_required)');
  });

  it('glint_orgs 中格式不正确的元素被忽略', async () => {
    await setup();
    gate.addUser({ email: 'a@example.com', orgs: [ORG, { id: 5 } as never, { id: 'x', slug: 'y' } as never, null as never] });
    const { b } = await login('a@example.com');
    expect((await (await b.get(`${app.baseUrl}/auth/me`)).json()).orgs).toEqual([expect.objectContaining({ gateOrgId: ORG.id })]);
  });

  it('glint_orgs 的 role/logo：同步到本地并经 /auth/me 透传；重新登录后角色更新', async () => {
    await setup();
    const u = gate.addUser({ email: 'a@example.com', orgs: [{ ...ORG, role: 'admin', logo: 'https://gate.example.com/assets/x.webp' }] });
    const { b } = await login('a@example.com');
    const me = await (await b.get(`${app.baseUrl}/auth/me`)).json();
    expect(me.orgs).toEqual([{ id: expect.any(String), gateOrgId: ORG.id, name: 'Acme', logo: 'https://gate.example.com/assets/x.webp', role: 'admin' }]);
    u.orgs = [{ ...ORG, role: 'member' }];
    const { b: b2 } = await login('a@example.com');
    const me2 = await (await b2.get(`${app.baseUrl}/auth/me`)).json();
    expect(me2.orgs[0]).toMatchObject({ role: 'member' });
  });

  it('logo：claims 缺字段不改，显式 null 清除（重新登录后 /auth/me 不再含 logo）', async () => {
    await setup();
    const u = gate.addUser({ email: 'a@example.com', orgs: [{ ...ORG, logo: 'https://gate.example.com/l.webp' }] });
    const { b } = await login('a@example.com');
    expect((await (await b.get(`${app.baseUrl}/auth/me`)).json()).orgs[0].logo).toBe('https://gate.example.com/l.webp');
    // claims 缺 logo 字段（旧版 Gate / 非 Gate IdP）：不改动已存 logo
    u.orgs = [ORG];
    const { b: b2 } = await login('a@example.com');
    expect((await (await b2.get(`${app.baseUrl}/auth/me`)).json()).orgs[0].logo).toBe('https://gate.example.com/l.webp');
    // 显式 null（新版 Gate 无 logo 时）：清除
    u.orgs = [{ ...ORG, logo: null }];
    const { b: b3 } = await login('a@example.com');
    expect((await (await b3.get(`${app.baseUrl}/auth/me`)).json()).orgs[0]).not.toHaveProperty('logo');
  });

  it('旧格式 claims（无 role/logo）仍可登录，/auth/me 不含这两个字段；非字符串的 role/logo 被忽略', async () => {
    await setup();
    gate.addUser({ email: 'a@example.com', orgs: [ORG] });
    gate.addUser({ email: 'b@example.com', orgs: [{ ...ORG, role: 5, logo: { x: 1 } } as never] });
    const { b } = await login('a@example.com');
    const o = (await (await b.get(`${app.baseUrl}/auth/me`)).json()).orgs[0];
    expect(o).not.toHaveProperty('role');
    expect(o).not.toHaveProperty('logo');
    const { b: b2 } = await login('b@example.com');
    const o2 = (await (await b2.get(`${app.baseUrl}/auth/me`)).json()).orgs[0];
    expect(o2).not.toHaveProperty('role');
    expect(o2).not.toHaveProperty('logo');
  });

  it('旧版端口实现（不识别 logo、replace 只收两个参数、无 roles）仍可工作', async () => {
    await setup();
    const base = createMemoryPorts();
    const legacy = {
      ...base.ports,
      users: { ...base.ports.users, upsertOrg: (i: { issuer: string; gateOrgId: string; slug: string; name: string }) => base.ports.users.upsertOrg({ issuer: i.issuer, gateOrgId: i.gateOrgId, slug: i.slug, name: i.name }) },
      access: { replace: (u: string, ids: string[]) => base.ports.access.replace(u, ids), add: (u: string, id: string) => base.ports.access.add(u, id), remove: base.ports.access.remove, list: base.ports.access.list },
    };
    await app.close();
    const port = await freePort();
    const baseUrl = `http://127.0.0.1:${port}`;
    gate.registerClient({ clientId: 'demo2', clientSecret: 's2', redirectUris: [`${baseUrl}/auth/callback`], postLogoutRedirectUris: [`${baseUrl}/`] });
    const a2 = createGlintAuth({ issuer: gate.issuer, clientId: 'demo2', clientSecret: 's2', baseUrl, postLogoutRedirectUri: `${baseUrl}/`, allowInsecureIssuer: true, ports: legacy });
    app = await startDemoServer(a2, port);
    gate.addUser({ email: 'a@example.com', orgs: [{ ...ORG, role: 'owner', logo: 'https://gate.example.com/l.webp' }] });
    const b = new Browser();
    await b.follow(`${baseUrl}/auth/login?login_hint=a%40example.com`);
    const me = await (await b.get(`${baseUrl}/auth/me`)).json();
    expect(me.orgs).toEqual([{ id: expect.any(String), gateOrgId: ORG.id, name: 'Acme' }]);
  });

  it('开通全部撤销后（orgIds 为空）会话与 PAT 均不再认证', async () => {
    await setup();
    gate.addUser({ email: 'a@example.com', orgs: [ORG] });
    const { b } = await login('a@example.com');
    const userId = [...mem.users.keys()][0]!;
    mem.pats.set('pat-1', userId);
    await mem.ports.access.replace(userId, []);
    expect((await b.get(`${app.baseUrl}/api/whoami`)).status).toBe(401);
    expect((await fetch(`${app.baseUrl}/api/whoami`, { headers: { authorization: 'ApiKey pat-1' } })).status).toBe(401);
  });

  it('重新登录时删除请求携带的旧会话', async () => {
    await setup();
    gate.addUser({ email: 'a@example.com', orgs: [ORG] });
    const { b } = await login('a@example.com');
    expect(mem.sessions.size).toBe(1);
    const old = [...mem.sessions.keys()][0]!;
    await b.follow(`${app.baseUrl}/auth/login?login_hint=a@example.com`);
    expect(mem.sessions.size).toBe(1);
    expect(mem.sessions.has(old)).toBe(false);
    expect((await b.get(`${app.baseUrl}/api/whoami`)).status).toBe(200);
  });

  it('purgeExpiredSessions 删除过期会话并返回数量', async () => {
    await setup();
    gate.addUser({ email: 'a@example.com', orgs: [ORG] });
    await login('a@example.com');
    expect(await auth.purgeExpiredSessions()).toBe(0);
    now = new Date(now.getTime() + SESSION_TTL_SEC * 1000 + 1);
    expect(await auth.purgeExpiredSessions()).toBe(1);
    expect(mem.sessions.size).toBe(0);
  });

  it('baseUrl 与 issuer 的末尾斜杠被规范化', async () => {
    gate = await createMockGate();
    const port = await freePort();
    const baseUrl = `http://127.0.0.1:${port}`;
    gate.registerClient({ clientId: 'demo', clientSecret: 'demo-secret', redirectUris: [`${baseUrl}/auth/callback`] });
    mem = createMemoryPorts();
    auth = createGlintAuth({ issuer: `${gate.issuer}/`, clientId: 'demo', clientSecret: 'demo-secret', baseUrl: `${baseUrl}/`, allowInsecureIssuer: true, ports: mem.ports });
    app = await startDemoServer(auth, port);
    gate.addUser({ email: 'a@example.com', orgs: [ORG] });
    const { url } = await login('a@example.com');
    expect(url.toString()).toBe(`${baseUrl}/projects/1`);
    expect(auth.config.issuer).toBe(gate.issuer);
    expect([...mem.users.values()][0]!.issuer).toBe(gate.issuer);
  });

  it('错误页不回显任意 error 文本', async () => {
    await setup();
    const br = new Browser();
    const start = await br.get(`${app.baseUrl}/auth/login?interactive=1`);
    const state = new URL(start.headers.get('location')!).searchParams.get('state')!;
    const res = await br.get(`${app.baseUrl}/auth/callback?error=${encodeURIComponent('<script>')}&state=${state}`);
    expect(res.status).toBe(401);
    expect(await res.text()).not.toContain('script');
  });
});
