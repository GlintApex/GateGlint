import { describe, it, expect, beforeEach, afterEach, vi } from 'vitest';
import Fastify, { type FastifyInstance } from 'fastify';
import { createMockGate, type MockGate } from '../testing/mockGate.js';
import { createMemoryPorts } from '../testing/memoryPorts.js';
import { Browser } from '../testing/browser.js';
import { createGlintAuth } from '../core.js';
import { freePort } from '../test/demoServer.js';
import { glintAuthFastify } from './index.js';

const ORG = { id: '0192f3a4-5b6c-7d8e-9f01-000000000002', slug: 'acme', name: 'Acme' };

describe('fastify adapter', () => {
  let gate: MockGate;
  let app: FastifyInstance;
  let baseUrl: string;
  let mem: ReturnType<typeof createMemoryPorts>;

  beforeEach(async () => {
    gate = await createMockGate();
    const port = await freePort();
    baseUrl = `http://127.0.0.1:${port}`;
    gate.registerClient({ clientId: 'demo', clientSecret: 'demo-secret', redirectUris: [`${baseUrl}/auth/callback`] });
    mem = createMemoryPorts();
    const auth = createGlintAuth({ issuer: gate.issuer, clientId: 'demo', clientSecret: 'demo-secret', baseUrl, eventsSecret: 'ev', allowInsecureIssuer: true, ports: mem.ports });
    app = Fastify();
    await app.register(glintAuthFastify, { auth });
    app.get('/api/whoami', { preHandler: app.requireAuth }, async (req) => req.principal);
    app.post('/api/echo', async (req) => req.body); // 确认插件没有破坏 App 自己的 JSON 解析
    await app.listen({ port, host: '127.0.0.1' });
  });
  afterEach(async () => { await app.close(); await gate.close(); });

  it('完整登录 → requireAuth 放行 → me → logout', async () => {
    const user = gate.addUser({ email: 'a@example.com', orgs: [ORG] });
    const b = new Browser();
    expect((await b.get(`${baseUrl}/api/whoami`)).status).toBe(401);
    const { url } = await b.follow(`${baseUrl}/auth/login?returnTo=/api/whoami&login_hint=a@example.com`);
    expect(url.pathname).toBe('/api/whoami');
    expect((await (await b.get(`${baseUrl}/api/whoami`)).json()).glintId).toBe(user.sub);
    expect((await (await b.get(`${baseUrl}/auth/me`)).json()).user.email).toBe('a@example.com');
    expect((await b.post(`${baseUrl}/auth/logout`)).status).toBe(200);
    expect((await b.get(`${baseUrl}/api/whoami`)).status).toBe(401);
  });

  it('events 使用原始请求体验签；backchannel 接受表单', async () => {
    const user = gate.addUser({ email: 'a@example.com', orgs: [ORG] });
    const b = new Browser();
    await b.follow(`${baseUrl}/auth/login?login_hint=a@example.com`);
    expect(await gate.sendEvent(`${baseUrl}/auth/events`, 'ev', { type: 'user.disabled', data: { sub: user.sub } })).toBe(204);
    expect((await b.get(`${baseUrl}/api/whoami`)).status).toBe(401);
    const res = await fetch(`${baseUrl}/auth/backchannel-logout`, { method: 'POST', headers: { 'content-type': 'application/x-www-form-urlencoded' }, body: 'logout_token=bad' });
    expect(res.status).toBe(400);
  });

  it('App 自己的 JSON 路由不受影响', async () => {
    const res = await fetch(`${baseUrl}/api/echo`, { method: 'POST', headers: { 'content-type': 'application/json' }, body: '{"a":1}' });
    expect(await res.json()).toEqual({ a: 1 });
  });

  it('会话存储故障：无关路由仍可用，requireAuth 与 /auth/me 返回 503 temporarily_unavailable', async () => {
    const spy = vi.spyOn(console, 'error').mockImplementation(() => {});
    mem.ports.sessions.find = async () => { throw new Error('store down'); };
    const headers = { cookie: 'glint_session=abc' };
    const echo = await fetch(`${baseUrl}/api/echo`, { method: 'POST', headers: { ...headers, 'content-type': 'application/json' }, body: '{"a":1}' });
    expect(echo.status).toBe(200);
    const who = await fetch(`${baseUrl}/api/whoami`, { headers });
    expect(who.status).toBe(503);
    expect(await who.json()).toEqual({ error: 'temporarily_unavailable' });
    const me = await fetch(`${baseUrl}/auth/me`, { headers });
    expect(me.status).toBe(503);
    expect(await me.json()).toEqual({ error: 'temporarily_unavailable' });
    expect(me.headers.get('cache-control')).toBe('no-store');
    // 没有凭证的请求不触发存储，仍是 401
    expect((await fetch(`${baseUrl}/api/whoami`)).status).toBe(401);
    expect(spy).toHaveBeenCalledWith('[glint-auth] principal resolution failed:', 'store down');
    spy.mockRestore();
  });

  it('/auth/me 响应带 cache-control: no-store（200 与 401）', async () => {
    gate.addUser({ email: 'a@example.com', orgs: [ORG] });
    const anon = await fetch(`${baseUrl}/auth/me`);
    expect(anon.status).toBe(401);
    expect(anon.headers.get('cache-control')).toBe('no-store');
    const b = new Browser();
    await b.follow(`${baseUrl}/auth/login?login_hint=a@example.com`);
    const ok = await b.get(`${baseUrl}/auth/me`);
    expect(ok.status).toBe(200);
    expect(ok.headers.get('cache-control')).toBe('no-store');
  });

  it('认证路由的 4xx 框架错误保持原状态码', async () => {
    const res = await fetch(`${baseUrl}/auth/events`, { method: 'POST', headers: { 'content-type': 'text/xml' }, body: '<x/>' });
    expect(res.status).toBe(415);
    expect(await res.json()).toEqual({ error: 'FST_ERR_CTP_INVALID_MEDIA_TYPE' });
  });

  it('认证路由内部错误：500 internal_error，不泄露内部信息', async () => {
    const spy = vi.spyOn(console, 'error').mockImplementation(() => {});
    mem.ports.sessions.delete = async () => { throw new Error('secret db detail'); };
    const res = await fetch(`${baseUrl}/auth/logout`, { method: 'POST', headers: { cookie: 'glint_session=abc' } });
    expect(res.status).toBe(500);
    expect(await res.json()).toEqual({ error: 'internal_error' });
    spy.mockRestore();
  });

  it('login 的重复查询参数取第一个：returnTo=/a 生效', async () => {
    gate.addUser({ email: 'a@example.com', orgs: [ORG] });
    const b = new Browser();
    const res = await b.get(`${baseUrl}/auth/login?returnTo=/a&returnTo=//evil.example.com&login_hint=a@example.com`);
    expect(res.status).toBe(302);
    const { url } = await b.follow(`${baseUrl}/auth/login?returnTo=/a&returnTo=//evil.example.com&login_hint=a@example.com`);
    expect(url.pathname).toBe('/a');
  });
});

describe('fastify adapter：部署在路径前缀下（/api）', () => {
  let gate: MockGate;
  let app: FastifyInstance;
  let origin: string;

  beforeEach(async () => {
    gate = await createMockGate();
    const port = await freePort();
    origin = `http://127.0.0.1:${port}`;
    gate.registerClient({ clientId: 'demo', clientSecret: 'demo-secret', redirectUris: [`${origin}/api/auth/callback`] });
    const auth = createGlintAuth({ issuer: gate.issuer, clientId: 'demo', clientSecret: 'demo-secret', baseUrl: `${origin}/api`, allowInsecureIssuer: true, ports: createMemoryPorts().ports });
    app = Fastify();
    await app.register(glintAuthFastify, { auth, prefix: '/api' });
    app.get('/api/whoami', { preHandler: app.requireAuth }, async (req) => req.principal);
    await app.listen({ port, host: '127.0.0.1' });
  });
  afterEach(async () => { await app.close(); await gate.close(); });

  it('完整登录（静默失败 → 交互）后 /api/auth/me 返回 200', async () => {
    const user = gate.addUser({ email: 'a@example.com', orgs: [ORG] });
    const b = new Browser();
    const { url } = await b.follow(`${origin}/api/auth/login?returnTo=/dashboard&login_hint=a@example.com`);
    expect(url.toString()).toBe(`${origin}/dashboard`);
    const me = await b.get(`${origin}/api/auth/me`);
    expect(me.status).toBe(200);
    expect((await me.json()).user.glintId).toBe(user.sub);
    expect((await b.get(`${origin}/api/whoami`)).status).toBe(200);
    expect((await fetch(`${origin}/auth/me`)).status).toBe(404);
  });

  it('tx cookie Path、静默失败跳转与错误页重试链接都带前缀', async () => {
    const start = await fetch(`${origin}/api/auth/login`, { redirect: 'manual' });
    expect(start.headers.getSetCookie()[0]).toContain('Path=/api/auth;');
    const state = new URL(start.headers.get('location')!).searchParams.get('state')!;
    const cookie = start.headers.getSetCookie()[0]!.split(';')[0]!;
    const silent = await fetch(`${origin}/api/auth/callback?error=login_required&state=${state}`, { redirect: 'manual', headers: { cookie } });
    expect(silent.headers.get('location')).toMatch(/^\/api\/auth\/login\?interactive=1/);
    const bad = await fetch(`${origin}/api/auth/callback?code=x&state=y`);
    expect(bad.status).toBe(400);
    expect(await bad.text()).toContain('href="/api/auth/login?interactive=1"');
  });
});
