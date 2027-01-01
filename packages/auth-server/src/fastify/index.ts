import fp from 'fastify-plugin';
import type { FastifyPluginAsync, FastifyReply, FastifyRequest, preHandlerAsyncHookHandler } from 'fastify';
import type { GlintAuth } from '../core.js';
import { normalizeQuery } from '../http.js';
import type { AuthResponse, Principal } from '../types.js';

declare module 'fastify' {
  interface FastifyRequest { principal: Principal | null }
  interface FastifyInstance { requireAuth: preHandlerAsyncHookHandler }
}

function send(reply: FastifyReply, r: AuthResponse) {
  if (r.setCookies?.length) reply.header('set-cookie', r.setCookies);
  for (const [k, v] of Object.entries(r.headers ?? {})) reply.header(k, v);
  if (r.redirect) return reply.redirect(r.redirect, r.status);
  return reply.code(r.status).send(r.body);
}

export interface GlintAuthFastifyOptions {
  auth: GlintAuth;
  /** 认证路由的路径前缀（如 '/api' → /api/auth/*）；fastify-plugin 会忽略 register 的 prefix，须用此选项。auth 的 baseUrl 必须包含同一前缀 */
  prefix?: string;
}

// principal 解析抛错（存储故障）的请求：受保护路由与 /auth/me 返回 503 而非 401
const resolutionFailed = new WeakSet<FastifyRequest>();

/** 未认证时的统一回复：解析失败 503，否则 401 */
function rejectUnauthenticated(req: FastifyRequest, reply: FastifyReply) {
  if (resolutionFailed.has(req)) return reply.code(503).send({ error: 'temporarily_unavailable' });
  return reply.code(401).send({ error: 'unauthenticated' });
}

const plugin: FastifyPluginAsync<GlintAuthFastifyOptions> = async (app, { auth, prefix = '' }) => {
  const base = `${prefix.replace(/\/+$/, '')}/auth`;
  app.decorateRequest('principal', null);
  app.addHook('onRequest', async (req: FastifyRequest) => {
    try {
      req.principal = await auth.resolvePrincipal({ cookieHeader: req.headers.cookie, authorization: req.headers.authorization });
    } catch (err) {
      // 存储故障时不拖垮无关路由：principal 为 null，但标记为解析失败
      console.error('[glint-auth] principal resolution failed:', err instanceof Error ? err.message : String(err));
      req.principal = null;
      resolutionFailed.add(req);
    }
  });
  app.decorate('requireAuth', async function (req: FastifyRequest, reply: FastifyReply) {
    if (!req.principal) return rejectUnauthenticated(req, reply);
  });

  // 认证路由放在独立作用域：原样拿到请求体（事件验签需要原始字节）
  await app.register(async (scope) => {
    scope.setErrorHandler((err: Error & { statusCode?: number; code?: string }, _req, reply) => {
      // 框架层 4xx（如不支持的 content-type、请求体过大）保留原状态码
      if (typeof err.statusCode === 'number' && err.statusCode >= 400 && err.statusCode < 500) {
        return reply.code(err.statusCode).send({ error: err.code ?? 'bad_request' });
      }
      console.error('[glint-auth] auth route error:', err.message);
      return reply.code(500).send({ error: 'internal_error' });
    });
    scope.removeContentTypeParser('application/json');
    scope.addContentTypeParser('application/json', { parseAs: 'string' }, (_req, body, done) => done(null, body));
    scope.addContentTypeParser('application/x-www-form-urlencoded', { parseAs: 'string' }, (_req, body, done) => done(null, body));

    scope.get(`${base}/login`, async (req, reply) => {
      return send(reply, await auth.login(normalizeQuery(req.query)));
    });
    scope.get(`${base}/callback`, async (req, reply) =>
      send(reply, await auth.callback(new URL(req.url, 'http://x').search.slice(1), req.headers.cookie)));
    scope.post(`${base}/logout`, async (req, reply) => send(reply, await auth.logout(req.headers.cookie)));
    scope.get(`${base}/me`, async (req, reply) => {
      reply.header('cache-control', 'no-store');
      return req.principal ? auth.me(req.principal) : rejectUnauthenticated(req, reply);
    });
    scope.post(`${base}/backchannel-logout`, async (req, reply) =>
      send(reply, await auth.backchannelLogout(new URLSearchParams(String(req.body ?? '')).get('logout_token') ?? undefined)));
    scope.post(`${base}/events`, async (req, reply) => {
      const sig = req.headers['glint-signature'];
      return send(reply, await auth.handleEvent(String(req.body ?? ''), typeof sig === 'string' ? sig : undefined));
    });
  });
};

export const glintAuthFastify = fp(plugin, { name: '@glintapex/auth-server', fastify: '5.x' });
