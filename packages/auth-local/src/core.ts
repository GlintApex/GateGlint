import { randomUUID } from 'node:crypto';
import { normalizeEmail, randomToken, sha256, type GlintMe } from '@glintapex/contracts';
import { clearCookie, createGlintAuth, parseCookies, serializeCookie, SESSION_TTL_SEC, type Principal } from '@glintapex/auth-server';
import { burnPasswordTime, hashPassword, validatePasswordPolicy, verifyHash } from './passwords.js';
import { assertNotBlocked, DECAY_MS, KNOWN_SOURCE_MS, POLICIES, reserveAttempt, sourceId, sourceOf, throttleKey } from './throttle.js';
import { LOCAL_ISSUER, LocalAuthError, type CodeKind, type DeprovisionReason, type LocalAccount, type LocalAuthChange, type LocalAuthEvent, type LocalAuthPorts, type LocalCode, type LocalRole, type RunInTransaction } from './types.js';

const HOUR = 3_600_000;
const DAY = 24 * HOUR;
/** 用过或过期的码保留多久，便于排查 */
const CODE_RETENTION_MS = 30 * DAY;

export interface LocalAuthConfig {
  /** resolveLoginMode() 的结果；不是 'local' 时直接抛错，防止其他登录方式下误开本地账号 */
  mode: string;
  /** App API 对外基址（含路径前缀），与 @glintapex/auth-server 的 baseUrl 相同；决定 cookie 是否 Secure */
  baseUrl: string;
  /** 网页的对外地址：同源检查与各种链接都以它为准 */
  webBaseUrl: string;
  /** 唯一的组织；id 写进数据库，不要更改 */
  org: { id?: string; slug: string; name: string };
  ports: LocalAuthPorts;
  transaction: RunInTransaction;
  /** 默认 'glint_session'，与 @glintapex/auth-server 相同 */
  cookieName?: string;
  /** 网页路径，默认 /login、/setup、/invite、/reset */
  pages?: Partial<Record<'login' | CodeKind, string>>;
  /** 有效期（毫秒），默认：邀请 7 天、重置 24 小时、初始化码 24 小时 */
  codeTtlMs?: Partial<Record<CodeKind, number>>;
  /**
   * 账号有变化时调用，供产品记审计。在事务提交之后、响应返回之前调用并等待它完成；回滚的操作不会触发。
   * 抛错不影响操作本身，只在 stderr 记下事件类型、对象 id 和错误名，不会重试。
   */
  onEvent?(event: LocalAuthEvent): void | Promise<void>;
  now?: () => Date;
}

export interface RequestContext {
  /** 客户端 IP；须由 App 正确配置可信代理后得到，否则限流会把所有人当成同一来源 */
  ip: string;
  cookieHeader?: string;
}
/** code 与 url 只在创建时返回一次，库里只有哈希；不要写进日志 */
export interface IssuedCode { id: string; code: string; url: string; expiresAt: Date }
export interface AccountSummary { id: string; userId: string; email: string; name: string; role: LocalRole; disabled: boolean; lastLoginAt: Date | null }
export interface InviteSummary { id: string; email: string; role: LocalRole; expiresAt: Date }
export interface SignedIn { userId: string; setCookies: string[] }

export type LocalAuth = ReturnType<typeof createLocalAuth>;

const invalidCredentials = () => new LocalAuthError(401, 'invalid_credentials');
const codeInvalid = () => new LocalAuthError(410, 'code_invalid');
const notFound = () => new LocalAuthError(404, 'not_found');
const badRequest = (field: string) => new LocalAuthError(400, 'invalid_request', { field });

function checkEmail(raw: string): string {
  const email = normalizeEmail(raw);
  // eslint-disable-next-line no-control-regex
  if (email.length > 254 || !/^[^\s@\u0000-\u001f\u007f]+@[^\s@\u0000-\u001f\u007f]+$/.test(email)) throw badRequest('email');
  return email;
}
function checkName(raw: string): string {
  const name = raw.trim();
  // eslint-disable-next-line no-control-regex
  if (!name || name.length > 200 || /[\u0000-\u001f\u007f]/.test(name)) throw badRequest('name');
  return name;
}
function checkNewPassword(pw: string): void {
  const reason = validatePasswordPolicy(pw);
  if (reason) throw new LocalAuthError(400, 'weak_password', { reason });
}
function checkRole(role: string): LocalRole {
  if (role !== 'admin' && role !== 'member') throw badRequest('role');
  return role;
}
const summary = (a: LocalAccount): AccountSummary =>
  ({ id: a.id, userId: a.userId, email: a.email, name: a.name, role: a.role, disabled: a.disabledAt !== null, lastLoginAt: a.lastLoginAt });

export function createLocalAuth(config: LocalAuthConfig) {
  if (config.mode !== 'local') throw new Error(`createLocalAuth: login mode is "${config.mode}", local accounts must stay disabled`);
  const { ports, transaction } = config;
  const now = config.now ?? (() => new Date());
  const cookieName = config.cookieName ?? 'glint_session';
  const secure = config.baseUrl.startsWith('https://');
  const webBase = config.webBaseUrl.replace(/\/+$/, '');
  const webOrigin = new URL(webBase).origin;
  const pages = { login: '/login', setup: '/setup', invite: '/invite', reset: '/reset', ...config.pages };
  const ttl = { invite: 7 * DAY, reset: DAY, setup: DAY, ...config.codeTtlMs };

  const orgKey = config.org.id ?? 'default';

  // 会话的解析规则（过期、停用、没有开通即失效、PAT）与 /auth/me 复用 auth-server 的实现，保证各登录方式完全一致。
  // 只用它不联网的部分；issuer 与 client 是占位值，它的 login / callback / 事件接口不会暴露
  const engine = createGlintAuth({
    issuer: LOCAL_ISSUER, clientId: 'local', clientSecret: randomToken(), baseUrl: config.baseUrl, cookieName, now,
    ports: {
      users: ports.users, access: ports.access, pats: ports.pats,
      // 只认本地登录建立的会话：从其他登录方式切换过来后，旧会话不再有效
      sessions: { ...bindSessions(ports), find: async (id) => { const s = await ports.sessions.find(id); return s?.issuer === LOCAL_ISSUER ? s : null; } },
    },
  });

  // 预先算好占位哈希：否则启动后第一个"账号不存在"的请求会明显更慢
  burnPasswordTime('').catch(() => {});

  // ---------- 事件 ----------

  type Recorder = (actorUserId: string | null, change: LocalAuthChange) => void;

  async function emit(event: Omit<LocalAuthEvent, 'orgId'> & LocalAuthChange): Promise<void> {
    try {
      await config.onEvent!({ ...event, orgId: await ports.users.findOrgId(LOCAL_ISSUER, orgKey) });
    } catch (e) {
      // 操作已经提交，不能再让它失败。只记 id 与错误名：数据库错误的消息可能含查询参数
      const { type, actorUserId, ...rest } = event;
      const target = 'userId' in rest ? rest.userId : 'inviteId' in rest ? rest.inviteId : rest.setupLinkId;
      console.error(`[glint-auth-local] onEvent failed: type=${type} actor=${actorUserId ?? '-'} target=${target}`, e instanceof Error ? e.name : typeof e, (e as { code?: unknown } | null)?.code ?? '');
    }
  }
  /** 会产生事件的写操作都走这里：提交之后才通知。事件随每次执行重新收集，产品的 transaction 重试时不会重复 */
  async function change<T>(fn: (tx: LocalAuthPorts, record: Recorder) => Promise<T>): Promise<T> {
    const { result, events } = await transaction(async (tx) => {
      const events: Parameters<typeof emit>[0][] = [];
      const result = await fn(tx, (actorUserId, c) => { events.push({ ...c, actorUserId, at: now() }); });
      return { result, events };
    });
    if (config.onEvent) for (const e of events) await emit(e);
    return result;
  }
  const ref = (a: LocalAccount) => ({ userId: a.userId, accountId: a.id });

  // ---------- 会话 ----------

  /** 每次都生成新 token，并删除请求带来的旧会话（防会话固定） */
  async function openSession(tx: LocalAuthPorts, userId: string, cookieHeader: string | undefined): Promise<string> {
    const old = parseCookies(cookieHeader)[cookieName];
    if (old) await tx.sessions.delete(sha256(old));
    const token = randomToken(32);
    await tx.sessions.create({ id: sha256(token), userId, issuer: LOCAL_ISSUER, gateSid: null, expiresAt: new Date(now().getTime() + SESSION_TTL_SEC * 1000), idToken: null });
    return serializeCookie(cookieName, token, { maxAgeSec: SESSION_TTL_SEC, secure });
  }

  async function logout(cookieHeader: string | undefined): Promise<{ setCookies: string[] }> {
    const token = parseCookies(cookieHeader)[cookieName];
    if (token) await ports.sessions.delete(sha256(token));
    return { setCookies: [clearCookie(cookieName, { secure })] };
  }

  async function login(input: { email: string; password: string }, ctx: RequestContext): Promise<SignedIn> {
    const at = now();
    const email = normalizeEmail(input.email);
    const pair = throttleKey('pair', email, sourceOf(ctx.ip));
    const ip = throttleKey('ip', sourceOf(ctx.ip));
    const account = throttleKey('account', email);
    const source = sourceId(email, ctx.ip);
    // 以下每一步都不区分账号是否存在：同样的查询、同样的计数、同样一次哈希计算、同样的响应
    const known = await ports.local.knowsSource(source, new Date(at.getTime() - KNOWN_SOURCE_MS));
    await assertNotBlocked(ports.local, known ? [pair, ip] : [pair, ip, account], at);
    await reserveAttempt(ports.local, 'pair', pair, at);

    const found = await ports.local.findAccount({ email });
    const usable = found && !found.disabledAt ? found : null;
    const ok = usable ? await verifyHash(usable.passwordHash, input.password) : (await burnPasswordTime(input.password), false);
    if (!usable || !ok) {
      await ports.local.bumpThrottle(ip, POLICIES.ip, at);
      await ports.local.bumpThrottle(account, POLICIES.account, at);
      throw invalidCredentials();
    }
    const cookie = await transaction(async (tx) => {
      // 校验密码期间账号可能被停用或改了密码：条件更新不成立就拒绝，避免旧密码在"会话全部失效"之后又建出新会话
      if (!(await tx.local.touchLogin(usable.id, usable.passwordHash, now()))) throw invalidCredentials();
      return openSession(tx, usable.userId, ctx.cookieHeader);
    });
    await ports.local.resetThrottle([pair]);
    await ports.local.rememberSource(source, at);
    return { userId: usable.userId, setCookies: [cookie] };
  }

  // ---------- 权限 ----------

  /** 只认网页会话：API 令牌不能管理账号 */
  function sessionUser(p: Principal | null): string {
    if (!p) throw new LocalAuthError(401, 'unauthenticated');
    if (p.via !== 'session') throw new LocalAuthError(403, 'session_required');
    return p.userId;
  }
  async function requireAdmin(tx: LocalAuthPorts, p: Principal | null): Promise<LocalAccount> {
    const a = await tx.local.findAccount({ userId: sessionUser(p) });
    if (!a || a.disabledAt || a.role !== 'admin') throw new LocalAuthError(403, 'admin_required');
    return a;
  }
  /** 管理操作：先取锁再查权限，这样"两个管理员同时停用对方"只会成功一个 */
  function asAdmin<T>(p: Principal | null, fn: (tx: LocalAuthPorts, actor: LocalAccount, record: (c: LocalAuthChange) => void) => Promise<T>): Promise<T> {
    sessionUser(p);
    return change(async (tx, record) => { await tx.local.lock(); const actor = await requireAdmin(tx, p); return fn(tx, actor, (c) => record(actor.userId, c)); });
  }
  async function target(tx: LocalAuthPorts, id: string): Promise<LocalAccount> {
    const a = await tx.local.findAccount({ id });
    if (!a) throw notFound();
    return a;
  }
  async function assertNotLastAdmin(tx: LocalAuthPorts, a: LocalAccount): Promise<void> {
    if (a.role === 'admin' && !a.disabledAt && (await tx.local.countActiveAdmins()) <= 1) throw new LocalAuthError(409, 'last_admin');
  }

  // ---------- 一次性码 ----------

  async function issueCode(tx: LocalAuthPorts, kind: CodeKind, input: Partial<Pick<LocalCode, 'accountId' | 'email' | 'role' | 'createdBy'>>): Promise<IssuedCode> {
    const code = randomToken(32);
    const row: LocalCode = { id: randomUUID(), kind, codeHash: sha256(code), accountId: null, email: null, role: null, createdBy: null, ...input, expiresAt: new Date(now().getTime() + ttl[kind]) };
    await tx.local.insertCode(row);
    // 放在 # 之后：浏览器不会把它发给服务器，也就不会进访问日志和 Referer
    return { id: row.id, code, url: `${webBase}${pages[kind]}#code=${code}`, expiresAt: row.expiresAt };
  }

  /** 查找可用的码；无效的按来源限流 */
  async function findCode(kind: CodeKind, code: string, ctx: RequestContext): Promise<LocalCode> {
    const key = throttleKey('code', sourceOf(ctx.ip));
    await assertNotBlocked(ports.local, [key], now());
    const row = await ports.local.findCode(kind, sha256(code), now());
    if (row) return row;
    await ports.local.bumpThrottle(key, POLICIES.code, now());
    throw codeInvalid();
  }
  /** 并发提交同一个码时只有一个能通过；之后的步骤抛错会连同"已使用"一起回滚 */
  async function consume(tx: LocalAuthPorts, code: LocalCode): Promise<void> {
    if (!(await tx.local.consumeCode(code.id, now()))) throw codeInvalid();
  }

  // ---------- 建账号 ----------

  const upsertOrg = (tx: LocalAuthPorts) =>
    tx.users.upsertOrg({ issuer: LOCAL_ISSUER, gateOrgId: orgKey, slug: config.org.slug, name: config.org.name });

  async function createAccount(tx: LocalAuthPorts, input: { email: string; name: string; passwordHash: string; role: LocalRole }): Promise<LocalAccount> {
    const id = randomUUID();
    const userId = await tx.users.upsertUser({ issuer: LOCAL_ISSUER, sub: id, email: input.email, name: input.name, picture: null });
    const account: LocalAccount = { id, userId, ...input, passwordChangedAt: now(), lastLoginAt: now(), disabledAt: null };
    if (!(await tx.local.insertAccount(account))) throw new LocalAuthError(409, 'email_taken');
    await tx.access.add(userId, await upsertOrg(tx), input.role);
    return account;
  }

  async function signInNew(create: (tx: LocalAuthPorts) => Promise<LocalAccount>, inviteId: string | null, ctx: RequestContext): Promise<SignedIn> {
    const { account, cookie } = await change(async (tx, record) => {
      await tx.local.lock();
      const account = await create(tx);
      record(account.userId, { type: 'account.created', ...ref(account), role: account.role, inviteId });
      return { account, cookie: await openSession(tx, account.userId, ctx.cookieHeader) };
    });
    await ports.local.rememberSource(sourceId(account.email, ctx.ip), now());
    return { userId: account.userId, setCookies: [cookie] };
  }

  /** 让此人所有已登录的地方下线，并通知产品撤销令牌。调用前必须已更新账号行（与 login 的 touchLogin 互斥） */
  async function cutOff(tx: LocalAuthPorts, userId: string, reason: DeprovisionReason): Promise<void> {
    await tx.sessions.deleteByUser(userId);
    await tx.onDeprovisioned(userId, reason);
  }

  return {
    config: { ...config, webOrigin },

    // 与 GlintAuth 同名同义
    resolvePrincipal: engine.resolvePrincipal,
    me: (p: Principal): Promise<GlintMe> => engine.me(p),
    logout,
    login,

    /** 未登录时网页应打开的登录页地址 */
    loginPageUrl: (returnTo: string) => `${webBase}${pages.login}?returnTo=${encodeURIComponent(returnTo)}`,

    async changePassword(p: Principal | null, input: { currentPassword: string; newPassword: string }, ctx: RequestContext): Promise<SignedIn> {
      const account = await ports.local.findAccount({ userId: sessionUser(p) });
      if (!account) throw notFound();
      const key = throttleKey('current', account.id);
      await reserveAttempt(ports.local, 'current', key, now());
      if (!(await verifyHash(account.passwordHash, input.currentPassword))) throw new LocalAuthError(400, 'invalid_current_password');
      await ports.local.resetThrottle([key]);
      checkNewPassword(input.newPassword);
      const passwordHash = await hashPassword(input.newPassword);
      const cookie = await change(async (tx, record) => {
        await tx.local.lock();
        await tx.local.revokeCodes({ kind: 'reset', accountId: account.id }, now());
        if (!(await tx.local.setPassword(account.id, passwordHash, now(), account.passwordHash))) throw new LocalAuthError(409, 'conflict');
        await cutOff(tx, account.userId, 'credentials_changed');
        record(account.userId, { type: 'password.changed', ...ref(account) });
        return openSession(tx, account.userId, ctx.cookieHeader);
      });
      return { userId: account.userId, setCookies: [cookie] };
    },

    // ---------- 首次初始化 ----------

    async setupRequired(): Promise<boolean> { return (await ports.local.countAccounts()) === 0; },

    /** 生成初始化码（旧的作废）。只应由能登录服务器的人在命令行调用，并直接显示在终端 */
    issueSetupCode(): Promise<IssuedCode> {
      return change(async (tx, record) => {
        await tx.local.lock();
        if ((await tx.local.countAccounts()) > 0) throw new LocalAuthError(409, 'setup_already_done');
        await tx.local.revokeCodes({ kind: 'setup' }, now());
        const link = await issueCode(tx, 'setup', {});
        record(null, { type: 'setup_link.created', setupLinkId: link.id });
        return link;
      });
    },

    async completeSetup(input: { code: string; email: string; name: string; password: string }, ctx: RequestContext): Promise<SignedIn> {
      const code = await findCode('setup', input.code, ctx);
      const email = checkEmail(input.email);
      const name = checkName(input.name);
      checkNewPassword(input.password);
      const passwordHash = await hashPassword(input.password);
      return signInNew(async (tx) => {
        await consume(tx, code);
        if ((await tx.local.countAccounts()) > 0) throw codeInvalid();
        return createAccount(tx, { email, name, passwordHash, role: 'admin' });
      }, null, ctx);
    },

    // ---------- 邀请 ----------

    async createInvite(p: Principal | null, input: { email: string; role: string }): Promise<IssuedCode> {
      const email = checkEmail(input.email);
      const role = checkRole(input.role);
      return asAdmin(p, async (tx, actor, record) => {
        if (await tx.local.findAccount({ email })) throw new LocalAuthError(409, 'email_taken');
        await tx.local.revokeCodes({ kind: 'invite', email }, now());
        const link = await issueCode(tx, 'invite', { email, role, createdBy: actor.id });
        record({ type: 'invite.created', inviteId: link.id, email, role });
        return link;
      });
    },
    async listInvites(p: Principal | null): Promise<InviteSummary[]> {
      await requireAdmin(ports, p);
      return (await ports.local.listCodes('invite', now())).map((c) => ({ id: c.id, email: c.email!, role: c.role!, expiresAt: c.expiresAt }));
    },
    revokeInvite(p: Principal | null, id: string): Promise<void> {
      return asAdmin(p, async (tx, _actor, record) => {
        if ((await tx.local.revokeCodes({ id, kind: 'invite' }, now())) === 0) throw notFound();
        record({ type: 'invite.revoked', inviteId: id });
      });
    },
    async inspectInvite(code: string, ctx: RequestContext): Promise<{ email: string; orgName: string; expiresAt: Date }> {
      const c = await findCode('invite', code, ctx);
      return { email: c.email!, orgName: config.org.name, expiresAt: c.expiresAt };
    },
    async acceptInvite(input: { code: string; name: string; password: string }, ctx: RequestContext): Promise<SignedIn> {
      const code = await findCode('invite', input.code, ctx);
      const name = checkName(input.name);
      checkNewPassword(input.password);
      const passwordHash = await hashPassword(input.password);
      return signInNew(async (tx) => {
        await consume(tx, code);
        return createAccount(tx, { email: code.email!, name, passwordHash, role: code.role! });
      }, code.id, ctx);
    },

    // ---------- 重置密码 ----------

    createResetLink(p: Principal | null, accountId: string): Promise<IssuedCode> {
      return asAdmin(p, async (tx, actor, record) => {
        const a = await target(tx, accountId);
        if (a.disabledAt) throw new LocalAuthError(409, 'account_disabled');
        await tx.local.revokeCodes({ kind: 'reset', accountId: a.id }, now());
        const link = await issueCode(tx, 'reset', { accountId: a.id, createdBy: actor.id });
        record({ type: 'reset_link.created', ...ref(a), resetLinkId: link.id });
        return link;
      });
    },
    /** 命令行恢复：为某个管理员生成重置链接。不检查调用者身份，只应由能登录服务器的人调用，绝不要接到 HTTP 上 */
    issueAdminResetLink(email: string): Promise<IssuedCode> {
      return change(async (tx, record) => {
        await tx.local.lock();
        const a = await tx.local.findAccount({ email: normalizeEmail(email) });
        if (!a || a.role !== 'admin' || a.disabledAt) throw new LocalAuthError(404, 'admin_not_found');
        await tx.local.revokeCodes({ kind: 'reset', accountId: a.id }, now());
        const link = await issueCode(tx, 'reset', { accountId: a.id });
        record(null, { type: 'reset_link.created', ...ref(a), resetLinkId: link.id });
        return link;
      });
    },
    async resetPassword(input: { code: string; password: string }, ctx: RequestContext): Promise<void> {
      const code = await findCode('reset', input.code, ctx);
      checkNewPassword(input.password);
      const passwordHash = await hashPassword(input.password);
      const account = await change(async (tx, record) => {
        await tx.local.lock();
        await consume(tx, code);
        const a = await tx.local.findAccount({ id: code.accountId! });
        if (!a || !(await tx.local.setPassword(a.id, passwordHash, now()))) throw codeInvalid();
        await tx.local.revokeCodes({ kind: 'reset', accountId: a.id }, now());
        await cutOff(tx, a.userId, 'credentials_changed');
        record(a.userId, { type: 'password.reset', ...ref(a), resetLinkId: code.id });
        return a;
      });
      // 持有重置链接即证明是本人：解除限流，并把当前来源记为认识的，保证被人恶意刷限流时也能登录
      await ports.local.resetThrottle([throttleKey('account', account.email), throttleKey('pair', account.email, sourceOf(ctx.ip)), throttleKey('current', account.id)]);
      await ports.local.rememberSource(sourceId(account.email, ctx.ip), now());
    },

    // ---------- 成员管理 ----------

    async listAccounts(p: Principal | null): Promise<AccountSummary[]> {
      await requireAdmin(ports, p);
      return (await ports.local.listAccounts()).map(summary);
    },
    disableAccount(p: Principal | null, accountId: string): Promise<void> {
      return asAdmin(p, async (tx, _actor, record) => {
        const a = await target(tx, accountId);
        if (a.disabledAt) return;
        await assertNotLastAdmin(tx, a);
        // 发给此人的重置链接、此人发出的邀请与重置链接都作废，不给被停用的管理员留后门
        await tx.local.revokeCodes({ accountId: a.id }, now());
        await tx.local.revokeCodes({ createdBy: a.id }, now());
        await tx.local.setDisabledAt(a.id, now());
        await tx.users.setDisabled(a.userId, true);
        // 同时去掉组织开通：只检查开通的地方（如节点认证）也立即失效
        await tx.access.replace(a.userId, [], {});
        await cutOff(tx, a.userId, 'disabled');
        record({ type: 'account.disabled', ...ref(a) });
      });
    },
    /** 重新启用：恢复登录资格；停用时撤销的会话、令牌不会恢复 */
    enableAccount(p: Principal | null, accountId: string): Promise<void> {
      return asAdmin(p, async (tx, _actor, record) => {
        const a = await target(tx, accountId);
        if (!a.disabledAt) return;
        await tx.local.setDisabledAt(a.id, null);
        await tx.users.setDisabled(a.userId, false);
        await tx.access.add(a.userId, await upsertOrg(tx), a.role);
        record({ type: 'account.enabled', ...ref(a) });
      });
    },
    async setRole(p: Principal | null, accountId: string, rawRole: string): Promise<void> {
      const role = checkRole(rawRole);
      return asAdmin(p, async (tx, _actor, record) => {
        const a = await target(tx, accountId);
        if (a.role === role) return;
        if (role !== 'admin') {
          await assertNotLastAdmin(tx, a);
          await tx.local.revokeCodes({ createdBy: a.id }, now());
        }
        await tx.local.setRole(a.id, role);
        if (!a.disabledAt) await tx.access.add(a.userId, await upsertOrg(tx), role);
        record({ type: 'account.role_changed', ...ref(a), role, previousRole: a.role });
      });
    },

    /** 定时（如每小时）调用：清理过期的会话、码与限流记录 */
    async purgeExpired(): Promise<void> {
      const t = now().getTime();
      await ports.sessions.deleteExpired(new Date(t));
      await ports.local.purge({ codes: new Date(t - CODE_RETENTION_MS), throttles: new Date(t - DECAY_MS), sources: new Date(t - KNOWN_SOURCE_MS) });
    },
  };
}

/** sessions 可能是类实例，不能直接展开 */
function bindSessions({ sessions: s }: LocalAuthPorts): LocalAuthPorts['sessions'] {
  return {
    create: (r) => s.create(r), find: (id) => s.find(id), delete: (id) => s.delete(id),
    deleteByGateSid: (i, g) => s.deleteByGateSid(i, g), deleteByUser: (u) => s.deleteByUser(u), deleteExpired: (b) => s.deleteExpired(b),
  };
}
