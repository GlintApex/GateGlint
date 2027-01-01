import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { signPayload } from '@glintapex/contracts';
import { createMemoryPorts } from './testing/memoryPorts.js';
import { Browser } from './testing/browser.js';
import { createMockGate } from './testing/mockGate.js';
import { createGlintAuth, type GlintAuth } from './core.js';
import type { GlintAuthConfig } from './types.js';
import { freePort, startDemoServer } from './test/demoServer.js';
import { startPlainIdp } from './test/plainIdp.js';

type Idp = Awaited<ReturnType<typeof startPlainIdp>>;

describe('标准 OIDC 可选能力', () => {
  let idp: Idp;
  let mem: ReturnType<typeof createMemoryPorts>;
  let auth: GlintAuth;
  let apps: { close(): Promise<void> }[];
  beforeEach(async () => {
    idp = await startPlainIdp();
    idp.state.idToken = { sub: 'u1', email: 'a@example.com', email_verified: true };
    mem = createMemoryPorts();
    apps = [];
    vi.spyOn(console, 'warn').mockImplementation(() => {});
    vi.spyOn(console, 'error').mockImplementation(() => {});
  });
  afterEach(async () => { vi.restoreAllMocks(); for (const a of apps) await a.close(); await idp.close(); });

  const PRESERVE = { issuerTrailingSlash: 'preserve' } as const;
  async function start(over: Partial<GlintAuthConfig> = {}) {
    const port = await freePort();
    const baseUrl = `http://127.0.0.1:${port}`;
    auth = createGlintAuth({
      issuer: idp.issuer, clientId: 'demo', clientSecret: 's', baseUrl, scope: 'openid email profile', allowInsecureIssuer: true,
      defaultOrg: { id: 'default', slug: 'default', name: 'Default' }, eventsSecret: 'ev', ports: mem.ports, ...over,
    });
    apps.push(await startDemoServer(auth, port));
    return baseUrl;
  }
  async function login(baseUrl: string, b = new Browser()) {
    const { res } = await b.follow(`${baseUrl}/auth/login`);
    return { b, res, text: await res.text() };
  }
  const whoami = async (baseUrl: string, b: Browser) => (await b.get(`${baseUrl}/api/whoami`)).status;

  describe('issuerTrailingSlash', () => {
    it('默认仍去掉斜杠：issuer 以 / 结尾的服务返回 503（与以前一致）', async () => {
      expect((await login(await start())).res.status).toBe(503);
    });

    it('preserve：能登录；写入端口的 issuer 不带斜杠', async () => {
      const base = await start(PRESERVE);
      const { b, res } = await login(base);
      expect(res.status).toBe(200);
      const stripped = idp.issuer.replace(/\/$/, '');
      expect([...mem.users.values()].map((u) => u.issuer)).toEqual([stripped]);
      expect([...mem.sessions.values()].map((s) => s.issuer)).toEqual([stripped]);
      expect([...mem.orgs.values()].map((o) => o.issuer)).toEqual([stripped]);
      expect(await whoami(base, b)).toBe(200);
    });

    it('根路径 issuer：默认配置下建立的用户，开启 preserve 后还是同一个用户', async () => {
      await idp.close();
      idp = await startPlainIdp('/');
      idp.state.idToken = { sub: 'u1', email: 'a@example.com' };
      expect((await login(await start())).res.status).toBe(200);
      const before = [...mem.users.keys()];
      expect((await login(await start(PRESERVE))).res.status).toBe(200);
      expect([...mem.users.keys()]).toEqual(before);
      expect(before).toHaveLength(1);
    });

    it('Gate 配置末尾多写了斜杠：默认行为不变，存的 issuer 与 Gate 的一致', async () => {
      const gate = await createMockGate();
      try {
        const base = await start({ issuer: `${gate.issuer}/`, clientSecret: 'demo-secret' });
        gate.registerClient({ clientId: 'demo', clientSecret: 'demo-secret', redirectUris: [`${base}/auth/callback`] });
        const user = gate.addUser({ email: 'g@example.com', orgs: [{ id: 'o1', slug: 'o', name: 'O' }] });
        const { res } = await new Browser().follow(`${base}/auth/login?login_hint=g@example.com`);
        expect(res.status).toBe(200);
        expect(await mem.ports.users.findUserId(gate.issuer, user.sub)).not.toBeNull();
      } finally { await gate.close(); }
    });

    it('preserve：back-channel logout 与事件按原值比对，并能找到已有用户', async () => {
      const base = await start(PRESERVE);
      const { b } = await login(base);
      expect((await auth.backchannelLogout(await idp.logoutToken('u1'))).status).toBe(200);
      expect(await whoami(base, b)).toBe(401);

      const send = (issuer: string) => {
        const body = JSON.stringify({ id: '0192f3a4-5b6c-7d8e-9f01-000000000001', occurredAt: new Date().toISOString(), issuer, type: 'user.disabled', data: { sub: '0192f3a4-5b6c-7d8e-9f01-0000000000aa' } });
        return auth.handleEvent(body, signPayload('ev', body, Math.floor(Date.now() / 1000)));
      };
      const uid = await mem.ports.users.upsertUser({ issuer: auth.config.issuer, sub: '0192f3a4-5b6c-7d8e-9f01-0000000000aa', email: 'e@example.com', name: 'E', picture: null });
      expect((await send(auth.config.issuer)).status).toBe(400);
      expect((await send(idp.issuer)).status).toBe(204);
      expect(mem.users.get(uid)?.disabled).toBe(true);
    });
  });

  describe('userInfoFallback', () => {
    beforeEach(() => { idp.state.idToken = { sub: 'u1' }; });

    it('默认不查 userinfo：缺 email 仍是 400', async () => {
      idp.state.userInfo = { sub: 'u1', email: 'a@example.com' };
      expect((await login(await start(PRESERVE))).res.status).toBe(400);
      expect(idp.state.userInfoCalls).toBe(0);
    });

    it('缺 email 时合并 userinfo 的 email、email_verified、群组后交给钩子；不接受 userinfo 里的协议声明', async () => {
      idp.state.idToken = { sub: 'u1', name: 'From ID Token', email_verified: true };
      idp.state.userInfo = { sub: 'u1', email: 'a@example.com', email_verified: false, name: 'x', groups: ['ops'], sid: 'evil', amr: ['mfa'] };
      const seen: Record<string, unknown>[] = [];
      expect((await login(await start({ ...PRESERVE, userInfoFallback: true, authorizeLogin: (c) => { seen.push(c); return true; } }))).res.status).toBe(200);
      expect(seen).toEqual([expect.objectContaining({ sub: 'u1', email: 'a@example.com', email_verified: false, name: 'From ID Token', groups: ['ops'] })]);
      expect(seen[0]).not.toHaveProperty('sid');
      expect(seen[0]).not.toHaveProperty('amr');
      expect([...mem.users.values()][0]).toMatchObject({ email: 'a@example.com', name: 'From ID Token' });
    });

    it('userinfo 没给 email_verified 时不沿用 ID Token 的', async () => {
      idp.state.idToken = { sub: 'u1', email_verified: true };
      idp.state.userInfo = { sub: 'u1', email: 'a@example.com' };
      const hook = vi.fn((c: Record<string, unknown>) => c.email_verified === true);
      expect((await login(await start({ ...PRESERVE, userInfoFallback: true, authorizeLogin: hook }))).res.status).toBe(403);
      expect(hook).toHaveBeenCalledOnce();
    });

    it('sub 不一致 → 400，不写入任何用户', async () => {
      idp.state.userInfo = { sub: 'someone-else', email: 'victim@example.com', email_verified: true };
      expect((await login(await start({ ...PRESERVE, userInfoFallback: true }))).res.status).toBe(400);
      expect(mem.users.size).toBe(0);
    });

    it('userinfo 也没有 email → 400；端点报错 → 400；断网 → 503', async () => {
      const base = await start({ ...PRESERVE, userInfoFallback: true });
      idp.state.userInfo = { sub: 'u1' };
      expect((await login(base)).res.status).toBe(400);
      idp.state.userInfo = null;
      expect((await login(base)).res.status).toBe(400);
      idp.state.userInfo = 'drop';
      expect((await login(base)).res.status).toBe(503);
      expect(mem.users.size).toBe(0);
    });

    it('ID Token 已有 email：不查 userinfo', async () => {
      idp.state.idToken = { sub: 'u1', email: 'a@example.com' };
      expect((await login(await start({ ...PRESERVE, userInfoFallback: true }))).res.status).toBe(200);
      expect(idp.state.userInfoCalls).toBe(0);
    });
  });

  describe('authorizeLogin', () => {
    it('在任何写入之前调用；拒绝 → 403，不建用户、组织、会话', async () => {
      const base = await start({ ...PRESERVE, authorizeLogin: async () => { expect(mem.users.size + mem.orgs.size + mem.sessions.size).toBe(0); return false; } });
      const { res, b, text } = await login(base);
      expect(res.status).toBe(403);
      expect(text).not.toContain('a@example.com');
      expect([mem.users.size, mem.orgs.size, mem.sessions.size]).toEqual([0, 0, 0]);
      expect(await whoami(base, b)).toBe(401);
    });

    it('只认严格的 true', async () => {
      const base = await start({ ...PRESERVE, authorizeLogin: (() => 'yes') as unknown as () => boolean });
      expect((await login(base)).res.status).toBe(403);
    });

    it('以前登录过的人被拒：旧会话与 PAT 失效；禁用标记不会被清除', async () => {
      let allow = true;
      const base = await start({ ...PRESERVE, authorizeLogin: () => allow });
      const { b } = await login(base);
      const userId = [...mem.users.keys()][0]!;
      mem.pats.set('pat', userId);
      expect(await whoami(base, b)).toBe(200);
      await mem.ports.users.setDisabled(userId, true);
      allow = false;
      expect((await login(base)).res.status).toBe(403);
      expect(mem.users.get(userId)?.disabled).toBe(true);
      await mem.ports.users.setDisabled(userId, false);
      expect(await whoami(base, b)).toBe(401);
      expect((await fetch(`${base}/api/whoami`, { headers: { authorization: 'Bearer pat' } })).status).toBe(401);
      expect(mem.sessions.size).toBe(0);
    });

    it('钩子抛错 → 503：不写入，也不影响已有会话；日志不含错误消息', async () => {
      let boom = false;
      const base = await start({ ...PRESERVE, authorizeLogin: () => { if (boom) throw new Error('a@example.com lookup failed'); return true; } });
      const { b } = await login(base);
      boom = true;
      expect((await login(base)).res.status).toBe(503);
      expect(await whoami(base, b)).toBe(200);
      expect(JSON.stringify(vi.mocked(console.error).mock.calls)).not.toContain('a@example.com');
    });
  });
});
