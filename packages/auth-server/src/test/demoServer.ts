import http from 'node:http';
import type { AddressInfo } from 'node:net';
import type { AuthResponse } from '../types.js';
import type { GlintAuth } from '../core.js';

function send(res: http.ServerResponse, r: AuthResponse) {
  if (r.setCookies?.length) res.setHeader('set-cookie', r.setCookies);
  for (const [k, v] of Object.entries(r.headers ?? {})) res.setHeader(k, v);
  if (r.redirect) { res.writeHead(r.status, { location: r.redirect }).end(); return; }
  const isText = typeof r.body === 'string';
  res.writeHead(r.status, isText ? {} : { 'content-type': 'application/json' }).end(r.body === undefined ? undefined : isText ? r.body : JSON.stringify(r.body));
}

/** 只为核心测试服务的最小适配器；/api/whoami 返回当前 principal */
export async function startDemoServer(auth: GlintAuth, port = 0): Promise<{ baseUrl: string; close(): Promise<void> }> {
  const server = http.createServer(async (req, res) => {
    const url = new URL(req.url!, 'http://x');
    let body = '';
    for await (const c of req) body += c;
    const cookie = req.headers.cookie;
    try {
      if (url.pathname === '/auth/login') return send(res, await auth.login(Object.fromEntries(url.searchParams)));
      if (url.pathname === '/auth/callback') return send(res, await auth.callback(url.search.slice(1), cookie));
      if (url.pathname === '/auth/logout') return send(res, await auth.logout(cookie));
      if (url.pathname === '/auth/backchannel-logout') return send(res, await auth.backchannelLogout(new URLSearchParams(body).get('logout_token') ?? undefined));
      if (url.pathname === '/auth/events') return send(res, await auth.handleEvent(body, req.headers['glint-signature'] as string | undefined));
      const p = await auth.resolvePrincipal({ cookieHeader: cookie, authorization: req.headers.authorization });
      if (url.pathname === '/auth/me') return send(res, p ? { status: 200, body: await auth.me(p) } : { status: 401, body: { error: 'unauthenticated' } });
      if (url.pathname === '/api/whoami') return send(res, p ? { status: 200, body: p } : { status: 401, body: { error: 'unauthenticated' } });
      send(res, { status: 200, body: 'page' });
    } catch (e) {
      send(res, { status: 500, body: { error: String(e) } });
    }
  });
  await new Promise<void>((r) => server.listen(port, '127.0.0.1', r));
  return { baseUrl: `http://127.0.0.1:${(server.address() as AddressInfo).port}`, close: () => new Promise((r) => server.close(() => r())) };
}
import net from 'node:net';
export async function freePort(): Promise<number> {
  return new Promise((resolve) => { const s = net.createServer(); s.listen(0, '127.0.0.1', () => { const { port } = s.address() as AddressInfo; s.close(() => resolve(port)); }); });
}
