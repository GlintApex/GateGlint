import 'reflect-metadata';
import { describe, it, expect, afterEach, vi } from 'vitest';
import { Controller, Get, Module, UseGuards, type INestApplication } from '@nestjs/common';
import { NestFactory } from '@nestjs/core';
import { createMockGate, type MockGate } from '../testing/mockGate.js';
import { createMemoryPorts } from '../testing/memoryPorts.js';
import { Browser } from '../testing/browser.js';
import { createGlintAuth } from '../core.js';
import { freePort } from '../test/demoServer.js';
import { GlintAuthModule, GlintAuthGuard, CurrentPrincipal } from './index.js';
import type { Principal } from '../types.js';

const ORG = { id: '0192f3a4-5b6c-7d8e-9f01-000000000002', slug: 'acme', name: 'Acme' };

@Controller('api')
class WhoAmIController {
  @Get('whoami')
  @UseGuards(GlintAuthGuard)
  whoami(@CurrentPrincipal() p: Principal) { return p; }
}

describe('nest adapter', () => {
  let gate: MockGate;
  let app: INestApplication;
  let origin: string;
  let mem: ReturnType<typeof createMemoryPorts>;

  /** prefix 非空时用 setGlobalPrefix 部署在路径前缀下 */
  async function start(prefix = '') {
    gate = await createMockGate();
    const port = await freePort();
    origin = `http://127.0.0.1:${port}`;
    const baseUrl = `${origin}${prefix ? `/${prefix}` : ''}`;
    gate.registerClient({ clientId: 'demo', clientSecret: 'demo-secret', redirectUris: [`${baseUrl}/auth/callback`] });
    mem = createMemoryPorts();
    const auth = createGlintAuth({ issuer: gate.issuer, clientId: 'demo', clientSecret: 'demo-secret', baseUrl, eventsSecret: 'ev', allowInsecureIssuer: true, ports: mem.ports });

    @Module({ imports: [GlintAuthModule.forRoot(auth)], controllers: [WhoAmIController] })
    class AppModule {}

    app = await NestFactory.create(AppModule, { rawBody: true, logger: false });
    if (prefix) app.setGlobalPrefix(prefix);
    await app.listen(port, '127.0.0.1');
    return baseUrl;
  }
  afterEach(async () => { await app?.close(); await gate?.close(); });

  it('登录、守卫、事件、登出', async () => {
    const baseUrl = await start();
    const user = gate.addUser({ email: 'a@example.com', orgs: [ORG] });
    const b = new Browser();
    expect((await b.get(`${baseUrl}/api/whoami`)).status).toBe(401);
    await b.follow(`${baseUrl}/auth/login?login_hint=a@example.com`);
    expect((await (await b.get(`${baseUrl}/api/whoami`)).json()).glintId).toBe(user.sub);
    const me = await b.get(`${baseUrl}/auth/me`);
    expect((await me.json()).user.email).toBe('a@example.com');
    expect(me.headers.get('cache-control')).toBe('no-store');

    expect(await gate.sendEvent(`${baseUrl}/auth/events`, 'ev', { type: 'user.disabled', data: { sub: user.sub } })).toBe(204);
    expect((await b.get(`${baseUrl}/api/whoami`)).status).toBe(401);
    const anon = await b.get(`${baseUrl}/auth/me`);
    expect(anon.status).toBe(401);
    expect(anon.headers.get('cache-control')).toBe('no-store');
    expect((await fetch(`${baseUrl}/auth/backchannel-logout`, { method: 'POST', headers: { 'content-type': 'application/x-www-form-urlencoded' }, body: 'logout_token=bad' })).status).toBe(400);
    expect((await b.post(`${baseUrl}/auth/logout`)).status).toBe(200);
  });

  it('会话存储故障：GlintAuthGuard 与 /auth/me 返回 503 temporarily_unavailable', async () => {
    const baseUrl = await start();
    const spy = vi.spyOn(console, 'error').mockImplementation(() => {});
    mem.ports.sessions.find = async () => { throw new Error('store down'); };
    const headers = { cookie: 'glint_session=abc' };
    const who = await fetch(`${baseUrl}/api/whoami`, { headers });
    expect(who.status).toBe(503);
    expect(await who.json()).toEqual({ error: 'temporarily_unavailable' });
    const me = await fetch(`${baseUrl}/auth/me`, { headers });
    expect(me.status).toBe(503);
    expect(await me.json()).toEqual({ error: 'temporarily_unavailable' });
    expect((await fetch(`${baseUrl}/api/whoami`)).status).toBe(401);
    expect(spy).toHaveBeenCalledWith('[glint-auth] principal resolution failed:', 'store down');
    spy.mockRestore();
  });

  it('setGlobalPrefix("api")：完整登录后 /api/auth/me 返回 200', async () => {
    const baseUrl = await start('api');
    const user = gate.addUser({ email: 'a@example.com', orgs: [ORG] });
    const b = new Browser();
    const { url } = await b.follow(`${baseUrl}/auth/login?returnTo=/dashboard&login_hint=a@example.com`);
    expect(url.toString()).toBe(`${origin}/dashboard`);
    const me = await b.get(`${origin}/api/auth/me`);
    expect(me.status).toBe(200);
    expect((await me.json()).user.glintId).toBe(user.sub);
  });
});
