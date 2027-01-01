import { hkdfSync } from 'node:crypto';
import * as oc from 'openid-client';
import { GLINT_SCOPES, isGlintAttrParam, isScreenHint, open, randomToken, seal, sha256, type GlintMe, type GlintOrgClaim, type ScreenHint } from '@glintapex/contracts';
import type { AuthResponse, GlintAuthConfig, LoginClaims, Principal } from './types.js';
import { clearCookie, htmlPage, parseCookies, safeReturnTo, serializeCookie } from './http.js';
import { createEventHandlers } from './events.js';
import { logoField } from './orgLogo.js';
import { createGateApi, type GateApi } from './gateApi.js';

export const SESSION_TTL_SEC = 43_200;
const TX_TTL_SEC = 600;
/** 事务 cookie 按 state 命名，多个标签页同时登录互不覆盖 */
const txCookieName = (state: string) => `glint_tx_${state.slice(0, 16)}`;
const OAUTH_ERRORS = new Set(['access_denied', 'login_required', 'interaction_required', 'consent_required', 'account_selection_required', 'invalid_request', 'unauthorized_client', 'server_error', 'temporarily_unavailable']);
/** 只属于 ID Token 的协议声明：不接受 userinfo 提供的同名字段 */
const ID_TOKEN_ONLY = ['iss', 'sub', 'aud', 'exp', 'iat', 'nbf', 'jti', 'nonce', 'sid', 'azp', 'auth_time', 'acr', 'amr', 'at_hash', 'c_hash'];
const SILENT_ERRORS = new Set(['login_required', 'interaction_required', 'consent_required', 'account_selection_required']);

/** screen：`signup` 时直接进 Gate 注册页（旧版 tx cookie 无此字段，按 null 处理） */
/** glintAttr：注册来源透传（0.10.0，落地页 CTA 的 glint_attr，只做长度与字符集检查，原样加到授权请求；旧版 tx cookie 无此字段） */
interface Tx { state: string; nonce: string; verifier: string; returnTo: string; silent: boolean; loginHint: string | null; screen?: ScreenHint | null; glintAttr?: string | null }

/** 网络故障（IdP 暂不可用），与令牌 / 响应无效区分 */
function isNetworkError(e: unknown): boolean {
  const cause = (e as { cause?: unknown } | undefined)?.cause;
  const code = (cause as { code?: unknown } | undefined)?.code;
  return e instanceof TypeError || cause instanceof TypeError || (typeof code === 'string' && /^(ECONN|ENOTFOUND|ETIMEDOUT|EAI_AGAIN|EHOSTUNREACH|UND_ERR)/.test(code));
}

/** ID Token 的声明优先；email 取自 userinfo 时 email_verified 也只认 userinfo 的，避免把另一处的"已验证"配给这个邮箱 */
function mergeUserInfo(idClaims: Record<string, unknown>, info: Record<string, unknown>): Record<string, unknown> {
  const extra = Object.fromEntries(Object.entries(info).filter(([k]) => !ID_TOKEN_ONLY.includes(k)));
  return { ...extra, ...idClaims, email: info.email, email_verified: info.email_verified };
}

export interface GlintAuth {
  readonly config: GlintAuthConfig;
  login(query: Record<string, string | undefined>): Promise<AuthResponse>;
  callback(rawQuery: string, cookieHeader: string | undefined): Promise<AuthResponse>;
  resolvePrincipal(input: { cookieHeader?: string; authorization?: string }): Promise<Principal | null>;
  me(p: Principal): Promise<GlintMe>;
  logout(cookieHeader: string | undefined): Promise<AuthResponse>;
  backchannelLogout(logoutToken: string | undefined): Promise<AuthResponse>;
  handleEvent(rawBody: string, signature: string | undefined): Promise<AuthResponse>;
  /** 删除已过期的 App 会话并返回数量；App 应定时（如每小时）调用，避免会话表无限增长 */
  purgeExpiredSessions(): Promise<number>;
  readonly gate: GateApi;
}

export function createGlintAuth(input: GlintAuthConfig): GlintAuth {
  // 规范化：去掉 baseUrl / issuer 的末尾斜杠，之后一律使用规范化后的 config
  const config: GlintAuthConfig = { ...input, baseUrl: input.baseUrl.replace(/\/+$/, ''), issuer: input.issuer.replace(/\/+$/, '') };
  // 协议里用的 issuer（discovery、iss 比对）；config.issuer 是写入端口的标识，始终不带末尾斜杠，保证已有 (issuer, sub) 不变
  const protocolIssuer = config.issuerTrailingSlash === 'preserve' ? input.issuer : config.issuer;
  const { ports } = config;
  const now = config.now ?? (() => new Date());
  const cookieName = config.cookieName ?? 'glint_session';
  const secure = config.baseUrl.startsWith('https://');
  const redirectUri = `${config.baseUrl}/auth/callback`;
  // 认证路由的路径（含部署前缀，如 /api/auth）：用于 tx cookie Path、重新登录跳转与错误页重试链接
  const authPath = `${new URL(config.baseUrl).pathname.replace(/\/+$/, '')}/auth`;
  const retryHref = `${authPath}/login?interactive=1`;
  // 事务 cookie 的加密密钥由 client secret 派生，App 无需额外配置
  const txKey = Buffer.from(hkdfSync('sha256', config.clientSecret, 'glint-auth', 'tx-cookie', 32));

  // discovery 结果缓存；失败时清空，下次请求重试
  let discovered: Promise<oc.Configuration> | null = null;
  function discover(): Promise<oc.Configuration> {
    discovered ??= oc
      .discovery(new URL(protocolIssuer), config.clientId, undefined, oc.ClientSecretBasic(config.clientSecret), config.allowInsecureIssuer ? { execute: [oc.allowInsecureRequests] } : undefined)
      .catch((e) => { discovered = null; throw e; });
    return discovered;
  }

  const clearTx = (state: string) => clearCookie(txCookieName(state), { path: authPath, secure });
  const unavailable = (): AuthResponse => ({ status: 503, headers: { 'content-type': 'text/html; charset=utf-8' }, body: htmlPage('Sign-in unavailable', 'The identity service is temporarily unavailable. Please try again shortly.', retryHref) });
  const failed = (status: number, msg: string, state?: string, retry = retryHref): AuthResponse => ({ status, headers: { 'content-type': 'text/html; charset=utf-8' }, ...(state ? { setCookies: [clearTx(state)] } : {}), body: htmlPage('Sign-in failed', msg, retry) });

  async function login(query: Record<string, string | undefined>): Promise<AuthResponse> {
    let cfg: oc.Configuration;
    try { cfg = await discover(); } catch { return unavailable(); }
    // screen=signup：注册必须交互，跳过 prompt=none 静默尝试；其他取值忽略
    const screen = isScreenHint(query.screen) ? query.screen : null;
    const tx: Tx = {
      state: oc.randomState(),
      nonce: oc.randomNonce(),
      verifier: oc.randomPKCECodeVerifier(),
      returnTo: safeReturnTo(query.returnTo),
      silent: query.interactive !== '1' && screen === null,
      loginHint: query.login_hint ? String(query.login_hint).slice(0, 320) : null,
      screen,
      glintAttr: isGlintAttrParam(query.glint_attr) ? query.glint_attr : null,
    };
    const url = oc.buildAuthorizationUrl(cfg, {
      redirect_uri: redirectUri,
      scope: config.scope ?? GLINT_SCOPES,
      state: tx.state,
      nonce: tx.nonce,
      code_challenge: await oc.calculatePKCECodeChallenge(tx.verifier),
      code_challenge_method: 'S256',
      ...(tx.silent ? { prompt: 'none' } : {}),
      ...(tx.loginHint ? { login_hint: tx.loginHint } : {}),
      ...(tx.screen ? { screen_hint: tx.screen } : {}),
      ...(tx.glintAttr ? { glint_attr: tx.glintAttr } : {}),
    });
    return { status: 302, redirect: url.toString(), setCookies: [serializeCookie(txCookieName(tx.state), seal(txKey, JSON.stringify(tx)), { maxAgeSec: TX_TTL_SEC, path: authPath, secure })] };
  }

  async function syncOrgs(issuer: string, userId: string, claimOrgs: unknown): Promise<string[]> {
    // 忽略格式不正确的元素（id/slug/name 必须都是字符串）
    const orgs: GlintOrgClaim[] = Array.isArray(claimOrgs)
      ? claimOrgs.filter((o): o is GlintOrgClaim => typeof o === 'object' && o !== null && typeof o.id === 'string' && typeof o.slug === 'string' && typeof o.name === 'string')
      : config.defaultOrg ? [config.defaultOrg] : [];
    const ids: string[] = [];
    const roles: Record<string, string> = {};
    for (const o of orgs) {
      // role/logo 为可选扩展字段：缺失或类型不符一律忽略（兼容旧版 Gate 与非 Gate IdP）
      // logo：缺失=不改（不传该字段），null=无/已清除，字符串=当前 logo（见 orgLogo.ts）
      const id = await ports.users.upsertOrg({ issuer, gateOrgId: o.id, slug: o.slug, name: o.name, ...logoField(o) });
      ids.push(id);
      if (typeof o.role === 'string' && o.role) roles[id] = o.role;
    }
    await ports.access.replace(userId, ids, roles);
    return ids;
  }

  async function callback(rawQuery: string, cookieHeader: string | undefined): Promise<AuthResponse> {
    const params = new URLSearchParams(rawQuery);
    const state = params.get('state');
    if (!state) return failed(400, 'Sign-in state missing. Please try again.');
    // 按回调中的 state 查找对应的事务 cookie；篡改的 state 找不到 cookie 或与之不符
    let tx: Tx;
    try { tx = JSON.parse(open(txKey, parseCookies(cookieHeader)[txCookieName(state)] ?? '')) as Tx; } catch { return failed(400, 'Your sign-in session expired. Please try again.'); }
    if (state !== tx.state) return failed(400, 'Sign-in state mismatch. Please try again.', state);
    const retry = tx.screen ? `${retryHref}&screen=${tx.screen}` : retryHref;
    const fail = (status: number, msg: string) => failed(status, msg, state, retry);

    const error = params.get('error');
    if (error) {
      if (tx.silent && SILENT_ERRORS.has(error)) {
        const q = new URLSearchParams({ interactive: '1', returnTo: tx.returnTo, ...(tx.loginHint ? { login_hint: tx.loginHint } : {}), ...(tx.screen ? { screen: tx.screen } : {}), ...(tx.glintAttr ? { glint_attr: tx.glintAttr } : {}) });
        return { status: 302, redirect: `${authPath}/login?${q}`, setCookies: [clearTx(state)] };
      }
      return fail(401, OAUTH_ERRORS.has(error) ? `Sign-in was cancelled or rejected (${error}).` : 'Sign-in was cancelled or rejected.');
    }

    let cfg: oc.Configuration;
    try { cfg = await discover(); } catch { return unavailable(); }
    let claims: Record<string, unknown>;
    let idToken: string | null = null;
    let accessToken: string;
    try {
      const tokens = await oc.authorizationCodeGrant(cfg, new URL(`${redirectUri}?${rawQuery}`), {
        pkceCodeVerifier: tx.verifier, expectedState: tx.state, expectedNonce: tx.nonce, idTokenExpected: true,
      });
      claims = tokens.claims() as Record<string, unknown>;
      idToken = typeof tokens.id_token === 'string' ? tokens.id_token : null;
      accessToken = tokens.access_token;
    } catch (e) {
      // 只记录错误名与消息，绝不记录 token / code
      const err = e as { name?: string; message?: string; cause?: unknown };
      console.warn('[glint-auth] code exchange failed:', err?.name, err?.message);
      if (isNetworkError(e)) return unavailable();
      return fail(400, 'Could not complete sign-in. Please try again.');
    }
    if (config.userInfoFallback && !claims.email && cfg.serverMetadata().userinfo_endpoint) {
      try {
        // 第三个参数：响应的 sub 必须与 ID Token 一致，否则抛错（OIDC Core §5.3.2）
        claims = mergeUserInfo(claims, await oc.fetchUserInfo(cfg, accessToken, String(claims.sub)));
      } catch (e) {
        const err = e as { name?: string; message?: string };
        console.warn('[glint-auth] userinfo request failed:', err?.name, err?.message);
        return isNetworkError(e) ? unavailable() : fail(400, 'Could not complete sign-in. Please try again.');
      }
    }
    if (typeof claims.email !== 'string' || !claims.email) return fail(400, 'The identity provider did not return an email address.');

    if (config.authorizeLogin) {
      let allowed: boolean;
      try {
        allowed = (await config.authorizeLogin(claims as LoginClaims)) === true;
      } catch (e) {
        // 只记错误名：消息由 App 产生，可能含声明内容
        console.error('[glint-auth] authorizeLogin threw:', e instanceof Error ? e.name : typeof e);
        return unavailable();
      }
      if (!allowed) {
        const existing = await ports.users.findUserId(config.issuer, String(claims.sub));
        if (existing) {
          await ports.access.replace(existing, [], {});
          await ports.sessions.deleteByUser(existing);
        }
        return fail(403, 'Your account is not allowed to sign in to this application.');
      }
    }

    // upsertUser 的契约：登录会清除 disabled 标记（重新登录即恢复）
    const userId = await ports.users.upsertUser({
      issuer: config.issuer,
      sub: String(claims.sub),
      email: claims.email,
      name: typeof claims.name === 'string' && claims.name ? claims.name : claims.email,
      picture: typeof claims.picture === 'string' ? claims.picture : null,
    });
    const orgIds = await syncOrgs(config.issuer, userId, claims.glint_orgs);
    if (orgIds.length === 0 && !config.allowNoOrg) return fail(403, 'Your account has no organization with access to this application.');

    // 同一浏览器重新登录：删除请求携带的旧会话，避免孤儿会话堆积
    const oldToken = parseCookies(cookieHeader)[cookieName];
    if (oldToken) await ports.sessions.delete(sha256(oldToken));
    const token = randomToken(32);
    await ports.sessions.create({
      id: sha256(token), userId, issuer: config.issuer,
      gateSid: typeof claims.sid === 'string' ? claims.sid : null,
      expiresAt: new Date(now().getTime() + SESSION_TTL_SEC * 1000),
      idToken,
    });
    return {
      status: 302,
      redirect: tx.returnTo,
      setCookies: [serializeCookie(cookieName, token, { maxAgeSec: SESSION_TTL_SEC, secure }), clearTx(state)],
    };
  }

  async function principalFor(userId: string, via: Principal['via'], sessionId?: string): Promise<Principal | null> {
    const user = await ports.users.getUser(userId);
    if (!user || user.disabled) return null;
    // 没有任何开通的 Org（全部被撤销）时，会话与 PAT 都不再认证；allowNoOrg 时例外
    const orgIds = await ports.access.list(userId);
    if (orgIds.length === 0 && !config.allowNoOrg) return null;
    return { userId, glintId: user.sub, issuer: user.issuer, email: user.email, name: user.name, orgIds, via, ...(sessionId ? { sessionId } : {}) };
  }

  async function resolvePrincipal(input: { cookieHeader?: string; authorization?: string }): Promise<Principal | null> {
    const m = /^(apikey|bearer)\s+(\S+)$/i.exec(input.authorization ?? '');
    if (m && ports.pats) {
      const userId = await ports.pats.resolve(m[2]!);
      if (userId) return principalFor(userId, 'pat');
      // PAT 未命中：回落到 cookie 会话
    }
    const token = parseCookies(input.cookieHeader)[cookieName];
    if (!token) return null;
    const id = sha256(token);
    const s = await ports.sessions.find(id);
    if (!s) return null;
    if (s.expiresAt <= now()) { await ports.sessions.delete(id); return null; }
    return principalFor(s.userId, 'session', id);
  }

  async function me(p: Principal): Promise<GlintMe> {
    const user = await ports.users.getUser(p.userId);
    const roles = (await ports.access.roles?.(p.userId)) ?? {};
    return {
      user: { glintId: p.glintId, email: p.email, name: p.name, picture: user?.picture ?? null },
      orgs: (await ports.users.getOrgs(p.orgIds)).map((o) => ({ ...o, ...(roles[o.id] ? { role: roles[o.id] } : {}) })),
    };
  }

  async function logout(cookieHeader: string | undefined): Promise<AuthResponse> {
    const token = parseCookies(cookieHeader)[cookieName];
    // 先取出会话里保存的 ID Token 作为 id_token_hint（Gate 据此直接登出、不弹确认页），再删除会话
    let idTokenHint: string | null = null;
    if (token) {
      const id = sha256(token);
      idTokenHint = (await ports.sessions.find(id))?.idToken ?? null;
      await ports.sessions.delete(id);
    }
    let endSessionUrl: string | null = null;
    try {
      const cfg = await discover();
      endSessionUrl = oc.buildEndSessionUrl(cfg, {
        client_id: config.clientId,
        ...(idTokenHint ? { id_token_hint: idTokenHint } : {}),
        ...(config.postLogoutRedirectUri ? { post_logout_redirect_uri: config.postLogoutRedirectUri } : {}),
      }).toString();
    } catch { /* Gate 不可用时仍完成本地登出 */ }
    return { status: 200, body: { endSessionUrl }, setCookies: [clearCookie(cookieName, { secure })] };
  }

  const events = createEventHandlers(config, discover, protocolIssuer);
  const gate = createGateApi({ issuer: config.issuer, clientId: config.clientId, clientSecret: config.clientSecret, gateApiBase: config.gateApiBase, fetchImpl: config.fetchImpl });

  const purgeExpiredSessions = () => ports.sessions.deleteExpired(now());

  return { config, login, callback, resolvePrincipal, me, logout, backchannelLogout: events.backchannelLogout, handleEvent: events.handleEvent, purgeExpiredSessions, gate };
}
