import fp from 'fastify-plugin';
import type { FastifyPluginAsync, FastifyReply, FastifyRequest } from 'fastify';
import { safeReturnTo, type GlintAuth } from '@glintapex/auth-server';
import { glintAuthFastify, type GlintAuthFastifyOptions } from '@glintapex/auth-server/fastify';
import type { LocalAuth, RequestContext, SignedIn } from '../core.js';
import type { LoginMode } from '../mode.js';
import { LocalAuthError } from '../types.js';

export interface GlintLocalAuthFastifyOptions {
  auth: LocalAuth;
  // 类型必须取自 auth-server/fastify，不要改写成 string：打包会删掉声明里没用到的导入，
  // 而使用方的 req.principal 与 app.requireAuth 类型就来自这条导入
  /** 认证路由的路径前缀（如 '/api' → /api/auth/*），与 glintAuthFastify 的同名选项相同 */
  prefix?: GlintAuthFastifyOptions['prefix'];
}

const MAX_INPUT = 1024;
/** 请求体里的必填字符串；空串与超长一律 400，错误里只有字段名 */
function str(req: FastifyRequest, field: string): string {
  const v = (req.body as Record<string, unknown> | null | undefined)?.[field];
  if (typeof v !== 'string' || v.length === 0 || v.length > MAX_INPUT) throw new LocalAuthError(400, 'invalid_request', { field });
  return v;
}

// principal 解析抛错（存储故障）的请求：返回 503 而非 401，与 glintAuthFastify 一致
const resolutionFailed = new WeakSet<FastifyRequest>();
function rejectUnauthenticated(req: FastifyRequest, reply: FastifyReply) {
  if (resolutionFailed.has(req)) return reply.code(503).send({ error: 'temporarily_unavailable' });
  return reply.code(401).send({ error: 'unauthenticated' });
}

const localPlugin: FastifyPluginAsync<GlintLocalAuthFastifyOptions> = async (app, { auth, prefix = '' }) => {
  const base = `${prefix.replace(/\/+$/, '')}/auth`;
  app.decorateRequest('principal', null);
  app.addHook('onRequest', async (req) => {
    try {
      req.principal = await auth.resolvePrincipal({ cookieHeader: req.headers.cookie, authorization: req.headers.authorization });
    } catch (err) {
      console.error('[glint-auth-local] principal resolution failed:', err instanceof Error ? err.name : typeof err);
      req.principal = null;
      resolutionFailed.add(req);
    }
  });
  app.decorate('requireAuth', async function (req: FastifyRequest, reply: FastifyReply) {
    if (!req.principal) return rejectUnauthenticated(req, reply);
  });

  await app.register(async (scope) => {
    scope.setErrorHandler((err: Error & { statusCode?: number; code?: string }, _req, reply) => {
      if (err instanceof LocalAuthError) {
        if (typeof err.details.retryAfterSec === 'number') reply.header('retry-after', String(err.details.retryAfterSec));
        return reply.code(err.status).send({ error: err.code, ...err.details });
      }
      // 框架层 4xx 只回错误码：解析错误的消息可能带出请求体片段
      if (typeof err.statusCode === 'number' && err.statusCode >= 400 && err.statusCode < 500) return reply.code(err.statusCode).send({ error: 'invalid_request' });
      // 只记错误名与代码：数据库错误的消息可能含查询参数（邮箱、哈希）
      console.error('[glint-auth-local] request failed:', err.name, err.code ?? '');
      return reply.code(500).send({ error: 'internal_error' });
    });
    scope.addHook('onRequest', async (req, reply) => {
      reply.header('cache-control', 'no-store');
      if (req.method === 'GET' || req.method === 'HEAD') return;
      // 同源检查（SameSite=Lax 之外的一层）：浏览器的写请求总会带其中至少一个头；都没有 = 非浏览器客户端，不受 CSRF 影响
      const site = req.headers['sec-fetch-site'];
      const origin = req.headers.origin;
      if ((site !== undefined && site !== 'same-origin' && site !== 'none') || (origin !== undefined && origin !== auth.config.webOrigin)) {
        return reply.code(403).send({ error: 'csrf_rejected' });
      }
    });

    const ctx = (req: FastifyRequest): RequestContext => ({ ip: req.ip, cookieHeader: req.headers.cookie });
    const signedIn = (reply: FastifyReply, r: SignedIn) => reply.header('set-cookie', r.setCookies).send({ ok: true });
    const id = (req: FastifyRequest) => (req.params as { id: string }).id;

    // 与 glintAuthFastify 相同的三个接口：网页端（@glintapex/auth-web）不需要区分登录方式
    scope.get(`${base}/login`, async (req, reply) => reply.redirect(auth.loginPageUrl(safeReturnTo((req.query as Record<string, unknown>).returnTo)), 302));
    scope.get(`${base}/me`, async (req, reply) => (req.principal ? auth.me(req.principal) : rejectUnauthenticated(req, reply)));
    scope.post(`${base}/logout`, async (req, reply) => reply.header('set-cookie', (await auth.logout(req.headers.cookie)).setCookies).send({ endSessionUrl: null }));

    scope.get(`${base}/local/status`, async () => ({ setupRequired: await auth.setupRequired() }));
    scope.post(`${base}/local/setup`, async (req, reply) =>
      signedIn(reply, await auth.completeSetup({ code: str(req, 'code'), email: str(req, 'email'), name: str(req, 'name'), password: str(req, 'password') }, ctx(req))));
    scope.post(`${base}/local/login`, async (req, reply) => signedIn(reply, await auth.login({ email: str(req, 'email'), password: str(req, 'password') }, ctx(req))));
    scope.post(`${base}/local/password`, async (req, reply) =>
      signedIn(reply, await auth.changePassword(req.principal, { currentPassword: str(req, 'currentPassword'), newPassword: str(req, 'newPassword') }, ctx(req))));
    // 码一律放在请求体里：放在路径里会进访问日志
    scope.post(`${base}/local/reset`, async (req) => { await auth.resetPassword({ code: str(req, 'code'), password: str(req, 'password') }, ctx(req)); return { ok: true }; });
    scope.post(`${base}/local/invites/inspect`, async (req) => auth.inspectInvite(str(req, 'code'), ctx(req)));
    scope.post(`${base}/local/invites/accept`, async (req, reply) =>
      signedIn(reply, await auth.acceptInvite({ code: str(req, 'code'), name: str(req, 'name'), password: str(req, 'password') }, ctx(req))));

    // 管理员
    scope.get(`${base}/local/invites`, async (req) => ({ invites: await auth.listInvites(req.principal) }));
    scope.post(`${base}/local/invites`, async (req, reply) => reply.code(201).send(await auth.createInvite(req.principal, { email: str(req, 'email'), role: str(req, 'role') })));
    scope.post(`${base}/local/invites/:id/revoke`, async (req) => { await auth.revokeInvite(req.principal, id(req)); return { ok: true }; });
    scope.get(`${base}/local/accounts`, async (req) => ({ accounts: await auth.listAccounts(req.principal) }));
    scope.post(`${base}/local/accounts/:id/reset-link`, async (req, reply) => reply.code(201).send(await auth.createResetLink(req.principal, id(req))));
    scope.post(`${base}/local/accounts/:id/disable`, async (req) => { await auth.disableAccount(req.principal, id(req)); return { ok: true }; });
    scope.post(`${base}/local/accounts/:id/enable`, async (req) => { await auth.enableAccount(req.principal, id(req)); return { ok: true }; });
    scope.post(`${base}/local/accounts/:id/role`, async (req) => { await auth.setRole(req.principal, id(req), str(req, 'role')); return { ok: true }; });
  });
};

export const glintLocalAuthFastify = fp(localPlugin, { name: '@glintapex/auth-local', fastify: '5.x' });

export interface GlintLoginFastifyOptions {
  /** resolveLoginMode() 的结果 */
  mode: LoginMode;
  /** 只在 mode 为 'local' 时调用 */
  local(): LocalAuth;
  /** 只在 mode 为 'gate' 或 'oidc' 时调用 */
  external(): GlintAuth;
  prefix?: string;
}

/** 按登录方式只注册一套接口：gate / oidc 下没有任何本地登录、邀请、重置接口；local 下没有 OIDC 回调与事件接口 */
const loginPlugin: FastifyPluginAsync<GlintLoginFastifyOptions> = async (app, { mode, local, external, prefix }) => {
  if (mode === 'local') await app.register(glintLocalAuthFastify, { auth: local(), prefix });
  else if (mode === 'gate' || mode === 'oidc') await app.register(glintAuthFastify, { auth: external(), prefix });
  else throw new Error(`glintLoginFastify: unknown login mode "${String(mode)}"`);
};
export const glintLoginFastify = fp(loginPlugin, { name: '@glintapex/auth-local/login', fastify: '5.x' });
