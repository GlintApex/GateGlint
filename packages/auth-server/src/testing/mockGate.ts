import http from 'node:http';
import { randomUUID } from 'node:crypto';
import type { AddressInfo } from 'node:net';
import type { Adapter, AdapterPayload, Configuration } from 'oidc-provider';
import { exportJWK, generateKeyPair, SignJWT, type JWK } from 'jose';
import { GLINT_SCOPES, SCOPE_CLAIMS, signPayload, SIGNATURE_HEADER, type GlintEvent, type GlintIdTokenClaims, type GlintOrgClaim } from '@glintapex/contracts';

/** 可覆盖的 claim 值（与真实 Gate 同一 scope→claim 映射 SCOPE_CLAIMS；默认 email_verified=true、amr=['pwd']、glint_platform_admin=false） */
export type MockClaimOverrides = Partial<Pick<GlintIdTokenClaims, 'email_verified' | 'picture' | 'amr' | 'glint_platform_admin'>>;
export interface MockUser { sub: string; email: string; name: string; orgs: GlintOrgClaim[] | null; claims: MockClaimOverrides }
export interface MockGate {
  issuer: string;
  registerClient(c: { clientId: string; clientSecret: string; redirectUris: string[]; postLogoutRedirectUris?: string[]; backchannelLogoutUri?: string }): void;
  /** claims：覆盖 claim 的值（如 `{ amr: ['pwd', 'otp', 'mfa'], glint_platform_admin: true }`）；返回的 MockUser.claims 可在之后修改，下次签发生效 */
  addUser(u: { email: string; name?: string; orgs?: GlintOrgClaim[] | null; sub?: string; claims?: MockClaimOverrides }): MockUser;
  /** iss 仅用于负面测试（默认为本模拟 Gate 的 issuer） */
  signLogoutToken(c: { aud: string; sid?: string; sub?: string; nonce?: string; iss?: string }): Promise<string>;
  sendEvent(url: string, secret: string, event: GlintEvent, opts?: { id?: string; issuer?: string }): Promise<number>;
  close(): Promise<void>;
}

/** 基于真实 oidc-provider 的模拟 Gate：内存存储，login_hint 自动登录 */
export async function createMockGate(opts: { port?: number } = {}): Promise<MockGate> {
  // oidc-provider 只提供 ESM：动态 import 使 CommonJS 产物（testing/index.cjs）也能加载它，且不依赖 require(esm)
  const { default: Provider } = await import('oidc-provider');
  const store = new Map<string, AdapterPayload>();
  const clients = new Map<string, AdapterPayload>();
  const users = new Map<string, MockUser>();

  class MemoryAdapter implements Adapter {
    constructor(private readonly name: string) {}
    private k(id: string) { return `${this.name}:${id}`; }
    async upsert(id: string, payload: AdapterPayload) { store.set(this.k(id), payload); }
    async find(id: string) { return this.name === 'Client' ? clients.get(id) : store.get(this.k(id)); }
    async findByUid(uid: string) { return [...store.entries()].find(([k, v]) => k.startsWith(`${this.name}:`) && v.uid === uid)?.[1]; }
    async findByUserCode(code: string) { return [...store.entries()].find(([k, v]) => k.startsWith(`${this.name}:`) && v.userCode === code)?.[1]; }
    async consume(id: string) { const p = store.get(this.k(id)); if (p) p.consumed = Math.floor(Date.now() / 1000); }
    async destroy(id: string) { store.delete(this.k(id)); }
    async revokeByGrantId(grantId: string) { for (const [k, v] of store) if (k.startsWith(`${this.name}:`) && v.grantId === grantId) store.delete(k); }
  }

  const { privateKey } = await generateKeyPair('ES256', { extractable: true });
  const jwk: JWK = { ...(await exportJWK(privateKey)), kid: 'mock-key', alg: 'ES256', use: 'sig' };

  const server = http.createServer();
  await new Promise<void>((r) => server.listen(opts.port ?? 0, '127.0.0.1', r));
  const issuer = `http://127.0.0.1:${(server.address() as AddressInfo).port}`;

  const configuration: Configuration = {
    adapter: (name: string) => new MemoryAdapter(name),
    findAccount: async (_ctx, sub) => {
      const u = users.get(sub);
      if (!u) return undefined;
      return {
        accountId: sub,
        claims: async () => ({
          sub, email: u.email, email_verified: true, name: u.name, glint_platform_admin: false,
          ...(u.orgs ? { glint_orgs: u.orgs } : {}), ...u.claims,
        }),
      };
    },
    // 与真实 Gate 同源的 scope → claim 映射（oidc-provider 只输出所请求 scope 内的 claim）
    claims: Object.fromEntries(Object.entries(SCOPE_CLAIMS).map(([s, c]) => [s, [...c]])),
    scopes: GLINT_SCOPES.split(' '),
    jwks: { keys: [jwk] } as Configuration['jwks'],
    cookies: { keys: ['mock-gate-cookie-key-0123456789abcdef'] },
    pkce: { required: () => true },
    responseTypes: ['code'],
    features: {
      devInteractions: { enabled: false },
      rpInitiatedLogout: {
        enabled: true,
        // 显式最小页面，避免 oidc-provider 输出默认实现的 NOTICE 日志
        async logoutSource(ctx, form) {
          ctx.type = 'html';
          ctx.body = `<!doctype html><html><head><meta charset="utf-8"><title>Sign out</title></head><body>${form}<button form="op.logoutForm" type="submit" name="logout" value="yes">Sign out</button></body></html>`;
        },
        async postLogoutSuccessSource(ctx) {
          ctx.type = 'html';
          ctx.body = '<!doctype html><html><head><meta charset="utf-8"><title>Signed out</title></head><body><p>Signed out</p></body></html>';
        },
      },
      backchannelLogout: { enabled: true },
    },
    routes: { authorization: '/oidc/auth', token: '/oidc/token', jwks: '/oidc/jwks', userinfo: '/oidc/me', end_session: '/oidc/session/end' },
    interactions: { url: (_ctx, i) => `/interaction/${i.uid}` },
    async loadExistingGrant(ctx) {
      const grant = new ctx.oidc.provider.Grant({ clientId: ctx.oidc.client!.clientId, accountId: ctx.oidc.session!.accountId! });
      grant.addOIDCScope(GLINT_SCOPES);
      await grant.save();
      return grant;
    },
    ttl: { Session: 3600, Grant: 3600, Interaction: 600, AuthorizationCode: 60, AccessToken: 600, IdToken: 600 },
    // 错误页：纯文本
    async renderError(ctx, out) {
      ctx.type = 'text/plain; charset=utf-8';
      ctx.body = `${out.error}: ${out.error_description ?? ''}`;
    },
  };
  (configuration as Record<string, unknown>).conformIdTokenClaims = false;
  const provider = new Provider(issuer, configuration);
  const callback = provider.callback();

  server.on('request', async (req, res) => {
    if (!req.url?.startsWith('/interaction/')) return callback(req, res);
    try {
      const details = await provider.interactionDetails(req, res);
      const hint = String(details.params.login_hint ?? '');
      const user = [...users.values()].find((u) => u.email === hint || u.sub === hint);
      if (!user) { res.writeHead(400, { 'content-type': 'text/plain' }).end('mock gate: unknown login_hint'); return; }
      // amr 由 oidc-provider 取自登录结果（与真实 Gate 的 finishLogin 一致），默认 ['pwd']，可经 MockUser.claims.amr 覆盖
      await provider.interactionFinished(req, res, { login: { accountId: user.sub, amr: user.claims.amr ?? ['pwd'] } }, { mergeWithLastSubmission: false });
    } catch (e) {
      res.writeHead(500, { 'content-type': 'text/plain' }).end(String(e));
    }
  });

  return {
    issuer,
    registerClient(c) {
      clients.set(c.clientId, {
        client_id: c.clientId, client_secret: c.clientSecret, redirect_uris: c.redirectUris,
        post_logout_redirect_uris: c.postLogoutRedirectUris ?? [],
        ...(c.backchannelLogoutUri ? { backchannel_logout_uri: c.backchannelLogoutUri, backchannel_logout_session_required: true } : {}),
        grant_types: ['authorization_code'], response_types: ['code'], token_endpoint_auth_method: 'client_secret_basic', id_token_signed_response_alg: 'ES256',
      } as AdapterPayload);
    },
    addUser(u) {
      const user: MockUser = { sub: u.sub ?? randomUUID(), email: u.email, name: u.name ?? u.email.split('@')[0]!, orgs: u.orgs === undefined ? [] : u.orgs, claims: { ...u.claims } };
      users.set(user.sub, user);
      return user;
    },
    /** 有意允许缺少 sid/sub 或携带 nonce 的 token，便于 SDK 编写负面测试 */
    async signLogoutToken(c) {
      const jwt = new SignJWT({ events: { 'http://schemas.openid.net/event/backchannel-logout': {} }, ...(c.sid ? { sid: c.sid } : {}), ...(c.nonce ? { nonce: c.nonce } : {}) })
        .setProtectedHeader({ alg: 'ES256', kid: 'mock-key', typ: 'logout+jwt' })
        .setIssuer(c.iss ?? issuer).setAudience(c.aud).setIssuedAt().setExpirationTime('2m').setJti(randomUUID());
      if (c.sub) jwt.setSubject(c.sub);
      return jwt.sign(privateKey);
    },
    async sendEvent(url, secret, event, opts = {}) {
      const body = JSON.stringify({ id: opts.id ?? randomUUID(), occurredAt: new Date().toISOString(), issuer: opts.issuer ?? issuer, ...event });
      const res = await fetch(url, { method: 'POST', headers: { 'content-type': 'application/json', [SIGNATURE_HEADER]: signPayload(secret, body, Math.floor(Date.now() / 1000)) }, body });
      return res.status;
    },
    close: () => {
      // 断开 keep-alive 连接，避免 close 被空闲连接拖住
      server.closeAllConnections();
      return new Promise((r) => server.close(() => r()));
    },
  };
}
