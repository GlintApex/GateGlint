import http from 'node:http';
import type { AddressInfo } from 'node:net';
import { exportJWK, generateKeyPair, SignJWT } from 'jose';

/**
 * 最小的"通用 OIDC 登录服务"，issuer 带路径与末尾斜杠：createMockGate 总在 ID Token 里带 email、issuer 也不带斜杠，覆盖不到这些情形。
 * idToken / userInfo 可在用例里随时改；userInfo 为 null 时返回 500，'drop' 时直接断开连接。
 */
export async function startPlainIdp(path = '/application/o/demo/') {
  const { privateKey, publicKey } = await generateKeyPair('ES256', { extractable: true });
  const jwk = { ...(await exportJWK(publicKey)), kid: 'k1', alg: 'ES256', use: 'sig' };
  const nonces = new Map<string, string>();
  const state = {
    idToken: { sub: 'u1' } as Record<string, unknown>,
    userInfo: { sub: 'u1' } as Record<string, unknown> | null | 'drop',
    userInfoCalls: 0,
  };
  let issuer = '';
  const sign = (claims: Record<string, unknown>, typ = 'JWT') =>
    new SignJWT(claims).setProtectedHeader({ alg: 'ES256', kid: 'k1', typ }).setIssuer(issuer).setAudience('demo').setIssuedAt().setExpirationTime('5m').sign(privateKey);

  const server = http.createServer(async (req, res) => {
    const url = new URL(req.url!, issuer);
    const json = (body: unknown, status = 200) => res.writeHead(status, { 'content-type': 'application/json' }).end(JSON.stringify(body));
    let body = '';
    for await (const c of req) body += c;
    const origin = new URL(issuer).origin;
    if (url.pathname === `${path.replace(/\/$/, '')}/.well-known/openid-configuration`) {
      return json({
        issuer, authorization_endpoint: `${origin}/authorize`, token_endpoint: `${origin}/token`, userinfo_endpoint: `${origin}/userinfo`, jwks_uri: `${origin}/jwks`,
        response_types_supported: ['code'], id_token_signing_alg_values_supported: ['ES256'], code_challenge_methods_supported: ['S256'],
      });
    }
    if (url.pathname === '/jwks') return json({ keys: [jwk] });
    if (url.pathname === '/authorize') {
      const code = `code-${nonces.size}`;
      nonces.set(code, url.searchParams.get('nonce')!);
      const back = new URL(url.searchParams.get('redirect_uri')!);
      back.search = new URLSearchParams({ code, state: url.searchParams.get('state')! }).toString();
      return res.writeHead(302, { location: back.toString() }).end();
    }
    if (url.pathname === '/token') {
      const nonce = nonces.get(new URLSearchParams(body).get('code')!);
      return json({ access_token: 'at', token_type: 'Bearer', expires_in: 300, id_token: await sign({ ...state.idToken, nonce }) });
    }
    if (url.pathname === '/userinfo') {
      state.userInfoCalls++;
      if (state.userInfo === 'drop') return req.socket.destroy();
      if (req.headers.authorization !== 'Bearer at' || !state.userInfo) return json({ error: 'server_error' }, 500);
      return json(state.userInfo);
    }
    return json({ error: 'not_found' }, 404);
  });
  await new Promise<void>((r) => server.listen(0, '127.0.0.1', r));
  issuer = `http://127.0.0.1:${(server.address() as AddressInfo).port}${path}`;
  return {
    issuer, state,
    logoutToken: (sub: string) => sign({ sub, jti: 'j1', events: { 'http://schemas.openid.net/event/backchannel-logout': {} } }, 'logout+jwt'),
    close: () => { server.closeAllConnections(); return new Promise<void>((r) => server.close(() => r())); },
  };
}
