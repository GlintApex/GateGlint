import { describe, it, expect, afterEach } from 'vitest';
import * as oc from 'openid-client';
import { createRemoteJWKSet, jwtVerify } from 'jose';
import { createMockGate, type MockGate } from './mockGate.js';
import { Browser } from './browser.js';
import { SCOPE_CLAIMS } from '@glintapex/contracts';

describe('mock gate', () => {
  let gate: MockGate;
  afterEach(async () => { await gate.close(); });

  it('login_hint 自动登录并签发含 glint_orgs 的 ID Token', async () => {
    gate = await createMockGate();
    gate.registerClient({ clientId: 'demo', clientSecret: 'secret', redirectUris: ['http://app.test/auth/callback'] });
    const org = { id: '0192f3a4-5b6c-7d8e-9f01-000000000002', slug: 'acme', name: 'Acme' };
    const user = gate.addUser({ email: 'a@example.com', orgs: [org] });
    const config = await oc.discovery(new URL(gate.issuer), 'demo', undefined, oc.ClientSecretBasic('secret'), { execute: [oc.allowInsecureRequests] });
    const verifier = oc.randomPKCECodeVerifier();
    const state = oc.randomState();
    const url = oc.buildAuthorizationUrl(config, {
      redirect_uri: 'http://app.test/auth/callback', scope: 'openid email profile glint', state,
      code_challenge: await oc.calculatePKCECodeChallenge(verifier), code_challenge_method: 'S256', login_hint: 'a@example.com',
    });
    const b = new Browser();
    const { url: cb } = await b.follow(url.toString(), { stopAt: (u) => u.host === 'app.test' });
    const tokens = await oc.authorizationCodeGrant(config, cb, { pkceCodeVerifier: verifier, expectedState: state });
    expect(tokens.claims()).toMatchObject({ sub: user.sub, email: 'a@example.com', glint_orgs: [org] });
  });

  /** 走一遍授权码流程，返回 ID Token claims */
  async function idTokenClaims(email: string, scope = 'openid email profile glint') {
    const config = await oc.discovery(new URL(gate.issuer), 'demo', undefined, oc.ClientSecretBasic('secret'), { execute: [oc.allowInsecureRequests] });
    const verifier = oc.randomPKCECodeVerifier();
    const state = oc.randomState();
    const url = oc.buildAuthorizationUrl(config, {
      redirect_uri: 'http://app.test/auth/callback', scope, state,
      code_challenge: await oc.calculatePKCECodeChallenge(verifier), code_challenge_method: 'S256', login_hint: email,
    });
    const { url: cb } = await new Browser().follow(url.toString(), { stopAt: (u) => u.host === 'app.test' });
    return (await oc.authorizationCodeGrant(config, cb, { pkceCodeVerifier: verifier, expectedState: state })).claims() as Record<string, unknown>;
  }

  it('按 contracts 的 SCOPE_CLAIMS 签发：默认 amr=[pwd]、glint_platform_admin=false；未请求的 scope 不出 claim', async () => {
    gate = await createMockGate();
    gate.registerClient({ clientId: 'demo', clientSecret: 'secret', redirectUris: ['http://app.test/auth/callback'] });
    const d = await (await fetch(`${gate.issuer}/.well-known/openid-configuration`)).json();
    expect(d.claims_supported).toEqual(expect.arrayContaining(Object.values(SCOPE_CLAIMS).flat()));
    gate.addUser({ email: 'd@example.com' });
    expect(await idTokenClaims('d@example.com')).toMatchObject({ amr: ['pwd'], glint_platform_admin: false, email_verified: true, glint_orgs: [] });
    const minimal = await idTokenClaims('d@example.com', 'openid');
    expect(minimal.amr).toEqual(['pwd']);
    expect(minimal).not.toHaveProperty('glint_platform_admin');
    expect(minimal).not.toHaveProperty('email');
  });

  it('调用方可覆盖 claim 的值（addUser 的 claims，或之后修改 MockUser.claims）', async () => {
    gate = await createMockGate();
    gate.registerClient({ clientId: 'demo', clientSecret: 'secret', redirectUris: ['http://app.test/auth/callback'] });
    const admin = gate.addUser({ email: 'pa@example.com', orgs: null, claims: { amr: ['pwd', 'otp', 'mfa'], glint_platform_admin: true, email_verified: false } });
    const c = await idTokenClaims('pa@example.com');
    expect(c).toMatchObject({ amr: ['pwd', 'otp', 'mfa'], glint_platform_admin: true, email_verified: false });
    expect(c).not.toHaveProperty('glint_orgs');
    admin.claims.glint_platform_admin = false;
    expect((await idTokenClaims('pa@example.com')).glint_platform_admin).toBe(false);
  });

  it('未知 login_hint → 400', async () => {
    gate = await createMockGate();
    gate.registerClient({ clientId: 'demo', clientSecret: 'secret', redirectUris: ['http://app.test/auth/callback'] });
    const url = new URL(`${gate.issuer}/oidc/auth`);
    for (const [k, v] of Object.entries({ client_id: 'demo', redirect_uri: 'http://app.test/auth/callback', response_type: 'code', scope: 'openid', code_challenge: 'x'.repeat(43), code_challenge_method: 'S256', login_hint: 'ghost@example.com' })) url.searchParams.set(k, v);
    const { res } = await new Browser().follow(url.toString(), { stopAt: (u) => u.host === 'app.test' });
    expect(res.status).toBe(400);
  });

  it('logout token 可用 JWKS 验证', async () => {
    gate = await createMockGate();
    const t = await gate.signLogoutToken({ aud: 'demo', sid: 'sid-1' });
    const { payload } = await jwtVerify(t, createRemoteJWKSet(new URL(`${gate.issuer}/oidc/jwks`)), { issuer: gate.issuer, audience: 'demo' });
    expect(payload.sid).toBe('sid-1');
    expect(typeof payload.exp).toBe('number');
    expect(payload.exp!).toBeGreaterThan(payload.iat!);
    expect(payload.events).toHaveProperty(['http://schemas.openid.net/event/backchannel-logout']);
  });
});
