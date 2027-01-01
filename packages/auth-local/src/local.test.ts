import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import Fastify, { type FastifyInstance, type InjectOptions } from 'fastify';
import { sha256 } from '@glintapex/contracts';
import { createLocalAuth, createAccountLinker, LOCAL_ISSUER, runLocalAuthCli, type LocalAuth, type LocalAuthConfig, type LocalAuthEvent } from './index.js';
import { glintLoginFastify } from './fastify/index.js';
import { createMemoryLocalAuth } from './testing/index.js';

const argon = vi.hoisted(() => ({ verifies: 0 }));
vi.mock('@node-rs/argon2', async (orig) => {
  const m = await orig<typeof import('@node-rs/argon2')>();
  return { ...m, verify: (...a: Parameters<typeof m.verify>) => { argon.verifies++; return m.verify(...a); } };
});

const WEB = 'https://app.example.com';
const PW = 'correct horse battery';
const PW2 = 'another long password';
const MIN = 60_000;
type Res = Awaited<ReturnType<FastifyInstance['inject']>>;

let mem: ReturnType<typeof createMemoryLocalAuth>;
let auth: LocalAuth;
let app: FastifyInstance;
let now: Date;
let logs: string[];

async function start(over: Partial<LocalAuthConfig> = {}) {
  mem = createMemoryLocalAuth();
  now = new Date('2027-01-01T00:00:00Z');
  auth = createLocalAuth({ mode: 'local', baseUrl: `${WEB}/api`, webBaseUrl: WEB, org: { slug: 'acme', name: 'Acme' }, ports: mem.ports, transaction: mem.transaction, now: () => now, ...over });
  app = Fastify({ trustProxy: true, logger: { level: 'trace', stream: { write: (l: string) => { logs.push(l); } } } });
  await app.register(glintLoginFastify, { mode: 'local', local: () => auth, external: () => { throw new Error('must not be called'); }, prefix: '/api' });
  app.get('/api/projects', { preHandler: app.requireAuth }, async (req) => ({ userId: req.principal!.userId, orgIds: req.principal!.orgIds }));
}
beforeEach(async () => {
  logs = [];
  for (const m of ['log', 'warn', 'error', 'info'] as const) vi.spyOn(console, m).mockImplementation((...a) => { logs.push(a.map(String).join(' ')); });
  await start();
});
afterEach(async () => { await app.close(); vi.restoreAllMocks(); });

const tick = (ms: number) => { now = new Date(now.getTime() + ms); };
const cookieOf = (r: Res) => String(r.headers['set-cookie'] ?? '').split(';')[0]!;
function call(method: 'GET' | 'POST', path: string, o: { body?: object; cookie?: string; ip?: string; headers?: Record<string, string> } = {}): Promise<Res> {
  const headers: Record<string, string> = { 'x-forwarded-for': o.ip ?? '192.0.2.1', ...(method === 'POST' ? { origin: WEB } : {}), ...(o.cookie ? { cookie: o.cookie } : {}), ...o.headers };
  return app.inject({ method, url: `/api${path}`, headers, ...(o.body ? { payload: o.body } : {}) } as InjectOptions) as Promise<Res>;
}
const login = (email: string, password: string, o: { ip?: string; cookie?: string } = {}) => call('POST', '/auth/local/login', { body: { email, password }, ...o });
const works = async (cookie: string) => (await call('GET', '/projects', { cookie })).statusCode === 200;

async function setup() {
  const { code } = await auth.issueSetupCode();
  const r = await call('POST', '/auth/local/setup', { body: { code, email: 'Admin@Example.com', name: 'Admin', password: PW } });
  expect(r.statusCode).toBe(200);
  return cookieOf(r);
}
async function member(admin: string, email = 'm@example.com', role = 'member') {
  const inv = await call('POST', '/auth/local/invites', { cookie: admin, body: { email, role } });
  expect(inv.statusCode).toBe(201);
  const r = await call('POST', '/auth/local/invites/accept', { body: { code: inv.json().code, name: 'Member', password: PW } });
  expect(r.statusCode).toBe(200);
  const account = [...mem.accounts.values()].find((a) => a.email === email)!;
  return { cookie: cookieOf(r), account };
}

describe('首次初始化', () => {
  it('初始化码建首个管理员并登录；/auth/me 与受保护接口可用', async () => {
    expect((await call('GET', '/auth/local/status')).json()).toEqual({ setupRequired: true });
    const cookie = await setup();
    expect((await call('GET', '/auth/local/status')).json()).toEqual({ setupRequired: false });
    const me = (await call('GET', '/auth/me', { cookie })).json();
    expect(me).toMatchObject({ user: { email: 'admin@example.com', name: 'Admin' }, orgs: [{ gateOrgId: 'default', name: 'Acme', role: 'admin' }] });
    const [account] = mem.accounts.values();
    expect([...mem.users.values()][0]).toMatchObject({ issuer: LOCAL_ISSUER, sub: account!.id });
  });

  it('只能用一次；已有账号后不能再生成；新码使旧码作废；过期无效', async () => {
    const old = await auth.issueSetupCode();
    const body = { email: 'a@example.com', name: 'A', password: PW };
    const next = await auth.issueSetupCode();
    expect((await call('POST', '/auth/local/setup', { body: { ...body, code: old.code } })).json()).toEqual({ error: 'code_invalid' });
    tick(24 * 60 * MIN);
    expect((await call('POST', '/auth/local/setup', { body: { ...body, code: next.code } })).statusCode).toBe(410);
    const { code } = await auth.issueSetupCode();
    expect((await call('POST', '/auth/local/setup', { body: { ...body, code } })).statusCode).toBe(200);
    expect((await call('POST', '/auth/local/setup', { body: { ...body, email: 'b@example.com', code } })).statusCode).toBe(410);
    await expect(auth.issueSetupCode()).rejects.toMatchObject({ code: 'setup_already_done' });
  });

  it('并发提交同一个初始化码：只成功一个', async () => {
    const { code } = await auth.issueSetupCode();
    const rs = await Promise.all([1, 2, 3, 4].map((i) => call('POST', '/auth/local/setup', { body: { code, email: `a${i}@example.com`, name: 'A', password: PW } })));
    expect(rs.map((r) => r.statusCode).sort()).toEqual([200, 410, 410, 410]);
    expect([mem.accounts.size, mem.users.size]).toEqual([1, 1]);
  });

  it('输入不合格不消耗初始化码', async () => {
    const { code } = await auth.issueSetupCode();
    const body = { code, email: 'a@example.com', name: 'A', password: 'short' };
    expect((await call('POST', '/auth/local/setup', { body })).json()).toEqual({ error: 'weak_password', reason: 'password_too_short' });
    expect((await call('POST', '/auth/local/setup', { body: { ...body, password: PW, email: 'nope' } })).json()).toEqual({ error: 'invalid_request', field: 'email' });
    expect((await call('POST', '/auth/local/setup', { body: { ...body, password: PW } })).statusCode).toBe(200);
  });
});

describe('登录与会话', () => {
  it('邮箱不分大小写；cookie 为 HttpOnly、SameSite=Lax、Secure；库里只有哈希', async () => {
    await setup();
    const r = await login(' ADMIN@example.com ', PW);
    expect(r.statusCode).toBe(200);
    expect(String(r.headers['set-cookie'])).toMatch(/^glint_session=[^;]+; Path=\/; Max-Age=43200; HttpOnly; SameSite=Lax; Secure$/);
    const token = cookieOf(r).split('=')[1]!;
    expect(mem.sessions.has(sha256(token))).toBe(true);
    expect(JSON.stringify([...mem.sessions])).not.toContain(token);
    expect([...mem.accounts.values()][0]!.passwordHash).toMatch(/^\$argon2id\$/);
  });

  it('登录后更换会话：旧 cookie 失效，也不接受客户端指定的 token', async () => {
    const old = await setup();
    const r = await login('admin@example.com', PW, { cookie: old });
    expect(cookieOf(r)).not.toBe(old);
    expect(await works(cookieOf(r))).toBe(true);
    expect(await works(old)).toBe(false);
    const fixed = await login('admin@example.com', PW, { cookie: 'glint_session=attacker-chosen' });
    expect(cookieOf(fixed)).not.toContain('attacker-chosen');
    expect(await works('glint_session=attacker-chosen')).toBe(false);
  });

  it('登出后会话失效；会话 12 小时到期', async () => {
    const cookie = await setup();
    expect((await call('POST', '/auth/logout', { cookie })).json()).toEqual({ endSessionUrl: null });
    expect(await works(cookie)).toBe(false);
    const again = cookieOf(await login('admin@example.com', PW));
    tick(12 * 60 * MIN);
    expect(await works(again)).toBe(false);
  });

  it('其他登录方式留下的会话不被接受', async () => {
    const cookie = await setup();
    const [s] = mem.sessions.values();
    mem.sessions.set(s!.id, { ...s!, issuer: 'https://id.example.com' });
    expect(await works(cookie)).toBe(false);
  });

  it('GET /auth/login 跳到网页登录页，只带站内 returnTo', async () => {
    expect((await call('GET', '/auth/login?returnTo=%2Fp%2F1')).headers.location).toBe(`${WEB}/login?returnTo=%2Fp%2F1`);
    expect((await call('GET', '/auth/login?returnTo=%2F%2Fevil.example.com')).headers.location).toBe(`${WEB}/login?returnTo=%2F`);
  });

  it('校验密码期间账号被停用或改了密码：不建会话', async () => {
    const admin = await setup();
    const { account } = await member(admin);
    const before = mem.sessions.size;
    const orig = mem.ports.local.touchLogin;
    vi.spyOn(mem.ports.local, 'touchLogin').mockImplementation(async (...a) => { mem.accounts.get(account.id)!.disabledAt = now; return orig(...a); });
    expect((await login('m@example.com', PW)).statusCode).toBe(401);
    expect(mem.sessions.size).toBe(before);
  });

  it('存储故障：受保护接口返回 503 而不是 401', async () => {
    const cookie = await setup();
    vi.spyOn(mem.ports.sessions, 'find').mockRejectedValue(new Error('db down'));
    expect((await call('GET', '/projects', { cookie })).statusCode).toBe(503);
    expect((await call('GET', '/auth/me', { cookie })).statusCode).toBe(503);
  });
});

describe('看不出账号是否存在', () => {
  it('不存在、密码错、已停用：响应、哈希计算次数、存储调用都相同', async () => {
    const admin = await setup();
    const { account } = await member(admin);
    const off = await member(admin, 'off@example.com');
    expect((await call('POST', `/auth/local/accounts/${off.account.id}/disable`, { cookie: admin })).statusCode).toBe(200);
    expect(account.email).toBe('m@example.com');

    const observe = async (email: string, password: string, ip: string) => {
      const ops: string[] = [];
      const spies = (Object.keys(mem.ports.local) as (keyof typeof mem.ports.local)[]).map((k) => {
        const orig = mem.ports.local[k] as (...a: unknown[]) => unknown;
        return vi.spyOn(mem.ports.local, k).mockImplementation(((...a: unknown[]) => { ops.push(k); return orig(...a); }) as never);
      });
      argon.verifies = 0;
      const r = await login(email, password, { ip });
      for (const s of spies) s.mockRestore();
      const { date: _d, ...headers } = r.headers;
      return { status: r.statusCode, body: r.body, headers, ops, verifies: argon.verifies };
    };
    const missing = await observe('nobody@example.com', 'wrong password', '192.0.2.10');
    expect(missing).toMatchObject({ status: 401, body: '{"error":"invalid_credentials"}', verifies: 1 });
    expect(await observe('m@example.com', 'wrong password', '192.0.2.11')).toEqual(missing);
    expect(await observe('off@example.com', PW, '192.0.2.12')).toEqual(missing);
  });

  it('限流对存在与不存在的账号表现一致', async () => {
    await setup();
    const run = async (email: string, ip: string) => { const out: string[] = []; for (let i = 0; i < 8; i++) { const r = await login(email, 'wrong', { ip }); out.push(`${r.statusCode}${r.body}`); } return out; };
    const a = await run('admin@example.com', '192.0.2.20');
    expect(a).toEqual(await run('nobody@example.com', '192.0.2.21'));
    expect(a.filter((x) => x.startsWith('429')).length).toBeGreaterThan(0);
  });
});

describe('限流', () => {
  it('同一来源对同一账号：第 7 次被拒并带 retry-after；封禁会到期；成功后清零', async () => {
    await setup();
    for (let i = 0; i < 6; i++) expect((await login('admin@example.com', 'wrong')).statusCode).toBe(401);
    const blocked = await login('admin@example.com', PW);
    expect(blocked.statusCode).toBe(429);
    expect(blocked.json()).toEqual({ error: 'too_many_attempts', retryAfterSec: 1 });
    expect(blocked.headers['retry-after']).toBe('1');
    tick(1001);
    expect((await login('admin@example.com', PW)).statusCode).toBe(200);
    for (let i = 0; i < 5; i++) expect((await login('admin@example.com', 'wrong')).statusCode).toBe(401);
  });

  it('并发突发绕不过', async () => {
    await setup();
    const rs = await Promise.all(Array.from({ length: 20 }, () => login('admin@example.com', 'wrong')));
    expect(rs.filter((r) => r.statusCode === 401).length).toBeLessThanOrEqual(6);
  });

  it('同一来源换着账号试：被来源限流挡住；IPv6 按 /64 归并', async () => {
    await setup();
    for (let i = 0; i < 21; i++) expect((await login(`u${i}@example.com`, 'wrong', { ip: `2001:db8:1:2::${i + 1}` })).statusCode).toBe(401);
    expect((await login('admin@example.com', PW, { ip: '2001:db8:1:2:ffff::1' })).statusCode).toBe(429);
    expect((await login('admin@example.com', PW, { ip: '2001:db8:1:3::1' })).statusCode).toBe(200);
  });

  it('别人不能把账号主人锁在外面：单一来源的攻击不影响他人；分布式攻击时，主人登录过的来源不受影响，新来源最多等 60 秒', async () => {
    await setup(); // 主人在 192.0.2.1
    for (let i = 0; i < 30; i++) await login('admin@example.com', 'wrong', { ip: '198.51.100.1' });
    expect((await login('admin@example.com', PW, { ip: '203.0.113.9' })).statusCode).toBe(200);

    for (let i = 0; i < 80; i++) await login('admin@example.com', 'wrong', { ip: `198.51.100.${i + 2}` });
    const fresh = await login('admin@example.com', PW, { ip: '203.0.113.50' });
    expect(fresh.statusCode).toBe(429);
    expect(fresh.json().retryAfterSec).toBeLessThanOrEqual(60);
    expect((await login('admin@example.com', PW, { ip: '192.0.2.1' })).statusCode).toBe(200);
    tick(60_001);
    expect((await login('admin@example.com', PW, { ip: '203.0.113.50' })).statusCode).toBe(200);
  });

  it('重置密码会解除限流', async () => {
    await setup();
    for (let i = 0; i < 80; i++) await login('admin@example.com', 'wrong', { ip: `198.51.100.${i + 2}` });
    const ip = '203.0.113.50';
    expect((await login('admin@example.com', PW, { ip })).statusCode).toBe(429);
    const { code } = await auth.issueAdminResetLink('admin@example.com');
    expect((await call('POST', '/auth/local/reset', { ip, body: { code, password: PW2 } })).statusCode).toBe(200);
    expect((await login('admin@example.com', PW2, { ip })).statusCode).toBe(200);
  });

  it('猜码按来源限流', async () => {
    for (let i = 0; i < 21; i++) expect((await call('POST', '/auth/local/reset', { body: { code: `x${i}`, password: PW } })).statusCode).toBe(410);
    expect((await call('POST', '/auth/local/invites/inspect', { body: { code: 'x' } })).statusCode).toBe(429);
  });

  it('改密码时猜原密码也受限', async () => {
    const cookie = await setup();
    const rs = [];
    for (let i = 0; i < 7; i++) rs.push((await call('POST', '/auth/local/password', { cookie, body: { currentPassword: 'wrong', newPassword: PW2 } })).statusCode);
    expect(rs).toEqual([400, 400, 400, 400, 400, 400, 429]);
  });

  it('限流表不含明文邮箱与 IP', async () => {
    await setup();
    await login('admin@example.com', 'wrong');
    const keys = [...mem.throttles.keys(), ...mem.sources.keys()].join();
    expect(keys).not.toMatch(/example|192\.0/);
  });
});

describe('邀请', () => {
  it('管理员邀请 → 查看 → 接受并登录；库里只有码的哈希；链接把码放在 # 之后', async () => {
    const admin = await setup();
    const inv = (await call('POST', '/auth/local/invites', { cookie: admin, body: { email: 'M@example.com', role: 'member' } })).json();
    expect(inv.url).toBe(`${WEB}/invite#code=${inv.code}`);
    expect(JSON.stringify([...mem.codes])).not.toContain(inv.code);
    expect((await call('GET', '/auth/local/invites', { cookie: admin })).body).not.toContain(inv.code);
    expect((await call('POST', '/auth/local/invites/inspect', { body: { code: inv.code } })).json()).toMatchObject({ email: 'm@example.com', orgName: 'Acme' });
    const r = await call('POST', '/auth/local/invites/accept', { body: { code: inv.code, name: 'M', password: PW } });
    expect(r.statusCode).toBe(200);
    expect((await call('GET', '/auth/me', { cookie: cookieOf(r) })).json().orgs[0].role).toBe('member');
  });

  it('一次性、并发只成功一个、7 天过期、可撤销、重发使旧的作废', async () => {
    const admin = await setup();
    const invite = async () => (await call('POST', '/auth/local/invites', { cookie: admin, body: { email: 'm@example.com', role: 'member' } })).json();
    const accept = (code: string) => call('POST', '/auth/local/invites/accept', { body: { code, name: 'M', password: PW } });
    const a = await invite();
    const b = await invite();
    expect((await accept(a.code)).statusCode).toBe(410);
    expect((await call('POST', `/auth/local/invites/${b.id}/revoke`, { cookie: admin })).statusCode).toBe(200);
    expect((await accept(b.code)).statusCode).toBe(410);
    const c = await invite();
    tick(7 * 24 * 60 * MIN);
    expect((await accept(c.code)).statusCode).toBe(410);
    const again = cookieOf(await login('admin@example.com', PW));
    const d = (await call('POST', '/auth/local/invites', { cookie: again, body: { email: 'm@example.com', role: 'member' } })).json();
    expect((await Promise.all([accept(d.code), accept(d.code), accept(d.code)])).map((r) => r.statusCode).sort()).toEqual([200, 410, 410]);
    expect((await accept(d.code)).statusCode).toBe(410);
    expect((await call('POST', '/auth/local/invites', { cookie: again, body: { email: 'm@example.com', role: 'member' } })).json()).toEqual({ error: 'email_taken' });
  });

  it('不同用途的码不能混用', async () => {
    const admin = await setup();
    const inv = (await call('POST', '/auth/local/invites', { cookie: admin, body: { email: 'm@example.com', role: 'member' } })).json();
    expect((await call('POST', '/auth/local/reset', { body: { code: inv.code, password: PW } })).statusCode).toBe(410);
    expect((await call('POST', '/auth/local/setup', { body: { code: inv.code, email: 'x@example.com', name: 'X', password: PW } })).statusCode).toBe(410);
  });

  it('没有开放注册：没有邀请码建不了账号', async () => {
    await setup();
    for (const p of ['register', 'signup', 'accounts']) expect((await call('POST', `/auth/local/${p}`, { body: { email: 'x@example.com', password: PW } })).statusCode).toBe(404);
  });
});

describe('凭证变更使旧会话全部失效', () => {
  it('改密码：其他会话失效，当前浏览器换新会话；旧密码不能再用；产品收到通知', async () => {
    const admin = await setup();
    const { cookie, account } = await member(admin);
    const other = cookieOf(await login('m@example.com', PW));
    const reset = (await call('POST', `/auth/local/accounts/${account.id}/reset-link`, { cookie: admin })).json();
    const r = await call('POST', '/auth/local/password', { cookie, body: { currentPassword: PW, newPassword: PW2 } });
    expect(r.statusCode).toBe(200);
    expect([await works(cookie), await works(other), await works(cookieOf(r))]).toEqual([false, false, true]);
    expect((await login('m@example.com', PW)).statusCode).toBe(401);
    expect((await login('m@example.com', PW2)).statusCode).toBe(200);
    expect(mem.deprovisioned).toEqual([{ userId: account.userId, reason: 'credentials_changed' }]);
    // 之前发出的重置链接一并作废
    expect((await call('POST', '/auth/local/reset', { body: { code: reset.code, password: PW } })).statusCode).toBe(410);
    expect(await works(admin)).toBe(true);
  });

  it('重置：全部会话失效；链接一次性、并发只成功一个、24 小时过期；不自动登录', async () => {
    const admin = await setup();
    const { cookie, account } = await member(admin);
    const link = async (as: string) => (await call('POST', `/auth/local/accounts/${account.id}/reset-link`, { cookie: as })).json();
    const { code, url } = await link(admin);
    expect(url).toBe(`${WEB}/reset#code=${code}`);
    const rs = await Promise.all([1, 2, 3].map((i) => call('POST', '/auth/local/reset', { body: { code, password: `${PW2} ${i}` } })));
    expect(rs.map((r) => r.statusCode).sort()).toEqual([200, 410, 410]);
    expect(rs.every((r) => r.headers['set-cookie'] === undefined)).toBe(true);
    expect(await works(cookie)).toBe(false);
    expect(mem.deprovisioned).toEqual([{ userId: account.userId, reason: 'credentials_changed' }]);
    const late = await link(admin);
    tick(24 * 60 * MIN);
    expect((await call('POST', '/auth/local/reset', { body: { code: late.code, password: PW } })).statusCode).toBe(410);
  });

  it('停用：会话、API 令牌、开通、未用的重置链接立即失效；不能再登录；重新启用后要重新登录', async () => {
    const admin = await setup();
    const { cookie, account } = await member(admin);
    mem.pats.set('pat', account.userId);
    const pat = () => call('GET', '/projects', { headers: { authorization: 'Bearer pat' } });
    expect((await pat()).statusCode).toBe(200);
    const reset = (await call('POST', `/auth/local/accounts/${account.id}/reset-link`, { cookie: admin })).json();
    expect((await call('POST', `/auth/local/accounts/${account.id}/disable`, { cookie: admin })).statusCode).toBe(200);
    expect(await works(cookie)).toBe(false);
    expect((await pat()).statusCode).toBe(401);
    expect(mem.deprovisioned).toEqual([{ userId: account.userId, reason: 'disabled' }]);
    expect(await mem.ports.access.list(account.userId)).toEqual([]);
    expect((await login('m@example.com', PW)).statusCode).toBe(401);
    expect((await call('POST', '/auth/local/reset', { body: { code: reset.code, password: PW2 } })).statusCode).toBe(410);
    expect((await call('POST', `/auth/local/accounts/${account.id}/reset-link`, { cookie: admin })).json()).toEqual({ error: 'account_disabled' });

    expect((await call('POST', `/auth/local/accounts/${account.id}/enable`, { cookie: admin })).statusCode).toBe(200);
    expect(await works(cookie)).toBe(false);
    expect(await works(cookieOf(await login('m@example.com', PW)))).toBe(true);
  });

  it('产品撤销令牌失败：停用整体回滚，不会停在一半', async () => {
    const admin = await setup();
    const { account } = await member(admin);
    vi.spyOn(mem.ports, 'onDeprovisioned').mockRejectedValueOnce(new Error('boom'));
    expect((await call('POST', `/auth/local/accounts/${account.id}/disable`, { cookie: admin })).statusCode).toBe(500);
    expect(mem.accounts.get(account.id)!.disabledAt).toBeNull();
  });
});

describe('管理权限', () => {
  it('成员、未登录、API 令牌都不能管理账号', async () => {
    const admin = await setup();
    const { cookie, account } = await member(admin);
    mem.pats.set('pat', [...mem.accounts.values()].find((a) => a.role === 'admin')!.userId);
    const routes: ['GET' | 'POST', string, object?][] = [
      ['GET', '/auth/local/accounts'], ['GET', '/auth/local/invites'], ['POST', '/auth/local/invites', { email: 'x@example.com', role: 'admin' }], ['POST', '/auth/local/invites/x/revoke'],
      ['POST', `/auth/local/accounts/${account.id}/disable`], ['POST', `/auth/local/accounts/${account.id}/enable`],
      ['POST', `/auth/local/accounts/${account.id}/role`, { role: 'admin' }], ['POST', `/auth/local/accounts/${account.id}/reset-link`],
    ];
    for (const [m, p, body] of routes) {
      expect((await call(m, p, { cookie, body })).json(), p).toEqual({ error: 'admin_required' });
      expect((await call(m, p, { body })).json(), p).toEqual({ error: 'unauthenticated' });
      expect((await call(m, p, { body, headers: { authorization: 'Bearer pat' } })).json(), p).toEqual({ error: 'session_required' });
    }
    expect((await call('POST', '/auth/local/password', { headers: { authorization: 'Bearer pat' }, body: { currentPassword: PW, newPassword: PW2 } })).statusCode).toBe(403);
  });

  it('不能停用或降级最后一个管理员；两个管理员同时停用对方只成功一个', async () => {
    const a = await setup();
    const me = [...mem.accounts.values()][0]!;
    await member(a);
    expect((await call('POST', `/auth/local/accounts/${me.id}/disable`, { cookie: a })).json()).toEqual({ error: 'last_admin' });
    expect((await call('POST', `/auth/local/accounts/${me.id}/role`, { cookie: a, body: { role: 'member' } })).json()).toEqual({ error: 'last_admin' });
    const b = await member(a, 'b@example.com', 'admin');
    const rs = await Promise.all([call('POST', `/auth/local/accounts/${b.account.id}/disable`, { cookie: a }), call('POST', `/auth/local/accounts/${me.id}/disable`, { cookie: b.cookie })]);
    expect(rs.map((r) => r.statusCode).sort()).not.toEqual([200, 200]);
    expect(await mem.ports.local.countActiveAdmins()).toBe(1);
  });

  it('降级立即生效；被停用或降级的管理员发出的邀请、重置链接作废', async () => {
    const a = await setup();
    const b = await member(a, 'b@example.com', 'admin');
    const inv = (await call('POST', '/auth/local/invites', { cookie: b.cookie, body: { email: 'backdoor@example.com', role: 'admin' } })).json();
    expect((await call('POST', `/auth/local/accounts/${b.account.id}/role`, { cookie: a, body: { role: 'member' } })).statusCode).toBe(200);
    expect((await call('GET', '/auth/local/accounts', { cookie: b.cookie })).statusCode).toBe(403);
    expect((await call('GET', '/auth/me', { cookie: b.cookie })).json().orgs[0].role).toBe('member');
    expect((await call('POST', '/auth/local/invites/accept', { body: { code: inv.code, name: 'X', password: PW } })).statusCode).toBe(410);
  });

  it('账号列表不含密码哈希', async () => {
    const admin = await setup();
    const r = await call('GET', '/auth/local/accounts', { cookie: admin });
    expect(r.json().accounts).toEqual([expect.objectContaining({ email: 'admin@example.com', role: 'admin', disabled: false })]);
    expect(r.body).not.toContain('argon2');
  });
});

describe('同源检查', () => {
  it('全部写接口拒绝跨源请求', async () => {
    const cookie = await setup();
    const paths = ['/auth/logout', ...['login', 'setup', 'password', 'reset', 'invites', 'invites/inspect', 'invites/accept', 'invites/x/revoke', 'accounts/x/disable', 'accounts/x/enable', 'accounts/x/role', 'accounts/x/reset-link'].map((p) => `/auth/local/${p}`)];
    for (const p of paths) {
      for (const headers of [{ origin: 'https://evil.example.com' }, { origin: 'null' }, { origin: WEB, 'sec-fetch-site': 'same-site' }, { 'sec-fetch-site': 'cross-site' }] as Record<string, string>[]) {
        const r = await call('POST', p, { cookie, headers, body: {} });
        expect([r.statusCode, r.json()], p).toEqual([403, { error: 'csrf_rejected' }]);
      }
    }
    expect(await works(cookie)).toBe(true);
  });

  it('不接受表单提交', async () => {
    await setup();
    const r = await app.inject({ method: 'POST', url: '/api/auth/local/login', headers: { 'content-type': 'application/x-www-form-urlencoded' }, payload: 'email=admin@example.com&password=x' });
    expect(r.statusCode).toBe(415);
  });
});

describe('命令行与换登录方式', () => {
  const run = async (argv: string[], withAuth = true) => {
    const out: string[] = [];
    const code = await runLocalAuthCli(argv, { ...(withAuth ? { auth } : {}), linker: createAccountLinker({ transaction: mem.transaction, now: () => now }), print: (l) => out.push(l) });
    return { code, out: out.join('\n') };
  };

  it('setup-code 与 reset-admin 打印一次性链接；非管理员、停用的账号不行', async () => {
    const s = await run(['setup-code']);
    const code = /#code=(\S+)/.exec(s.out)![1]!;
    expect((await call('POST', '/auth/local/setup', { body: { code, email: 'admin@example.com', name: 'A', password: PW } })).statusCode).toBe(200);
    const admin = cookieOf(await login('admin@example.com', PW));
    await member(admin);
    const r = await run(['reset-admin', 'Admin@example.com']);
    expect(r.code).toBe(0);
    expect((await call('POST', '/auth/local/reset', { body: { code: /#code=(\S+)/.exec(r.out)![1]!, password: PW2 } })).statusCode).toBe(200);
    expect(await works(admin)).toBe(false);
    expect((await login('admin@example.com', PW2)).statusCode).toBe(200);
    expect(await run(['reset-admin', 'm@example.com'])).toEqual({ code: 1, out: 'Failed: admin_not_found' });
    expect((await run(['setup-code'])).code).toBe(1);
    expect((await run(['nope'])).code).toBe(2);
    expect((await run(['reset-admin', 'admin@example.com'], false)).code).toBe(2);
  });

  it('逐个关联：用户 id、组织 id 与开通不变；本地账号与会话失效', async () => {
    const admin = await setup();
    const { cookie, account } = await member(admin);
    const orgIds = await mem.ports.access.list(account.userId);
    expect((await run(['link-org', 'https://id.example.com/', 'default'], false)).code).toBe(0);
    expect((await run(['link-account', 'm@example.com', 'https://id.example.com/', 'sub-1'], false)).code).toBe(0);
    expect(mem.users.get(account.userId)).toMatchObject({ issuer: 'https://id.example.com', sub: 'sub-1' });
    expect(await mem.ports.users.findOrgId('https://id.example.com', 'default')).toBe(orgIds[0]);
    expect(await mem.ports.access.list(account.userId)).toEqual(orgIds);
    expect(await works(cookie)).toBe(false);
    expect((await login('m@example.com', PW)).statusCode).toBe(401);
  });

  it('不按邮箱合并：登录服务里已有同邮箱的人时，只认给出的 sub；身份被占用或账号已停用则拒绝', async () => {
    const admin = await setup();
    const { account } = await member(admin);
    const squatter = await mem.ports.users.upsertUser({ issuer: 'https://id.example.com', sub: 'squatter', email: 'm@example.com', name: 'S', picture: null });
    expect(await run(['link-account', 'm@example.com', 'https://id.example.com', 'squatter'])).toEqual({ code: 1, out: 'Failed: identity_taken' });
    expect(mem.users.get(account.userId)!.issuer).toBe(LOCAL_ISSUER);
    expect(mem.users.has(squatter)).toBe(true);
    await call('POST', `/auth/local/accounts/${account.id}/disable`, { cookie: admin });
    expect(await run(['link-account', 'm@example.com', 'https://id.example.com', 'real'])).toEqual({ code: 1, out: 'Failed: account_disabled' });
  });
});

describe('日志', () => {
  it('走完全部流程（含失败）后，日志里没有码、密码、会话 token', async () => {
    const secrets = [PW, PW2, 'wrong-password-xyz'];
    const s = await auth.issueSetupCode();
    const c1 = await call('POST', '/auth/local/setup', { body: { code: s.code, email: 'admin@example.com', name: 'A', password: PW } });
    const admin = cookieOf(c1);
    const inv = (await call('POST', '/auth/local/invites', { cookie: admin, body: { email: 'm@example.com', role: 'member' } })).json();
    await call('POST', '/auth/local/invites/inspect', { body: { code: inv.code } });
    const c2 = cookieOf(await call('POST', '/auth/local/invites/accept', { body: { code: inv.code, name: 'M', password: PW } }));
    const id = [...mem.accounts.values()].find((a) => a.role === 'member')!.id;
    const reset = (await call('POST', `/auth/local/accounts/${id}/reset-link`, { cookie: admin })).json();
    vi.spyOn(mem.ports.local, 'consumeCode').mockRejectedValueOnce(Object.assign(new Error(`query failed: ${sha256(reset.code)} ${reset.code}`), { code: 'P2010' }));
    expect((await call('POST', '/auth/local/reset', { body: { code: reset.code, password: PW2 } })).statusCode).toBe(500);
    await call('POST', '/auth/local/reset', { body: { code: reset.code, password: PW2 } });
    await login('m@example.com', 'wrong-password-xyz');
    await app.inject({ method: 'POST', url: '/api/auth/local/login', headers: { 'content-type': 'application/json' }, payload: `{"password":"${PW}` });
    const all = logs.join('\n');
    expect(all).toContain('P2010');
    for (const secret of [...secrets, s.code, inv.code, reset.code, sha256(reset.code), admin.split('=')[1]!, c2.split('=')[1]!]) expect(all).not.toContain(secret);
  });
});

describe('onEvent', () => {
  let events: LocalAuthEvent[];
  const restart = async (over: Partial<LocalAuthConfig> = {}) => { await app.close(); await start({ onEvent: (e) => { events.push(e); }, ...over }); };
  beforeEach(async () => { events = []; await restart(); });
  const post = async (path: string, cookie: string | undefined, body?: object, status = 200) => {
    const r = await call('POST', `/auth/local/${path}`, { cookie, body });
    expect(r.statusCode, path).toBe(status);
    return r;
  };

  it('每种变更都说明谁对谁做了什么，且不含密码、一次性码、链接、哈希', async () => {
    const setupLink = await auth.issueSetupCode();
    const adminCookie = cookieOf(await post('setup', undefined, { code: setupLink.code, email: 'admin@example.com', name: 'Admin', password: PW }));
    const inv = (await post('invites', adminCookie, { email: 'M@example.com', role: 'member' }, 201)).json();
    const memberCookie = cookieOf(await post('invites/accept', undefined, { code: inv.code, name: 'M', password: PW }));
    const inv2 = (await post('invites', adminCookie, { email: 'x@example.com', role: 'admin' }, 201)).json();
    await post(`invites/${inv2.id}/revoke`, adminCookie);
    const accountOf = (email: string) => [...mem.accounts.values()].find((a) => a.email === email)!;
    const [admin, m] = [accountOf('admin@example.com'), accountOf('m@example.com')];
    await post('password', memberCookie, { currentPassword: PW, newPassword: PW2 });
    const reset = (await post(`accounts/${m.id}/reset-link`, adminCookie, undefined, 201)).json();
    await post('reset', undefined, { code: reset.code, password: PW });
    await post(`accounts/${m.id}/role`, adminCookie, { role: 'admin' });
    await post(`accounts/${m.id}/disable`, adminCookie);
    await post(`accounts/${m.id}/enable`, adminCookie);
    const cli = await auth.issueAdminResetLink('admin@example.com');

    const [orgId] = mem.orgs.keys();
    const M = { userId: m.userId, accountId: m.id };
    const by = (actorUserId: string | null, rest: object, org: string | null = orgId!) => ({ actorUserId, orgId: org, at: now, ...rest });
    expect(events).toEqual([
      by(null, { type: 'setup_link.created', setupLinkId: setupLink.id }, null), // 此时还没有组织
      by(admin.userId, { type: 'account.created', userId: admin.userId, accountId: admin.id, role: 'admin', inviteId: null }),
      by(admin.userId, { type: 'invite.created', inviteId: inv.id, email: 'm@example.com', role: 'member' }),
      by(m.userId, { type: 'account.created', ...M, role: 'member', inviteId: inv.id }),
      by(admin.userId, { type: 'invite.created', inviteId: inv2.id, email: 'x@example.com', role: 'admin' }),
      by(admin.userId, { type: 'invite.revoked', inviteId: inv2.id }),
      by(m.userId, { type: 'password.changed', ...M }),
      by(admin.userId, { type: 'reset_link.created', ...M, resetLinkId: reset.id }),
      by(m.userId, { type: 'password.reset', ...M, resetLinkId: reset.id }),
      by(admin.userId, { type: 'account.role_changed', ...M, role: 'admin', previousRole: 'member' }),
      by(admin.userId, { type: 'account.disabled', ...M }),
      by(admin.userId, { type: 'account.enabled', ...M }),
      by(null, { type: 'reset_link.created', userId: admin.userId, accountId: admin.id, resetLinkId: cli.id }),
    ]);
    const text = JSON.stringify(events);
    for (const code of [setupLink.code, inv.code, inv2.code, reset.code, cli.code]) { expect(text).not.toContain(code); expect(text).not.toContain(sha256(code)); }
    for (const secret of [PW, PW2, 'argon2', '#code=']) expect(text).not.toContain(secret);
  });

  it('没有变化、被拒绝或回滚的操作不产生事件', async () => {
    const admin = await setup();
    const { account } = await member(admin);
    events.length = 0;
    await post(`accounts/${account.id}/enable`, admin);
    await post(`accounts/${account.id}/role`, admin, { role: 'member' });
    await post('invites', admin, { email: 'm@example.com', role: 'member' }, 409);
    await post('invites/nope/revoke', admin, undefined, 404);
    await post('reset', undefined, { code: 'nope', password: PW }, 410);
    await login('m@example.com', 'wrong');
    await login('m@example.com', PW);
    vi.spyOn(mem.ports, 'onDeprovisioned').mockRejectedValueOnce(new Error('boom'));
    await post(`accounts/${account.id}/disable`, admin, undefined, 500);
    expect(events).toEqual([]);
  });

  it('提交之后才调用；产品的 transaction 重试时只通知一次', async () => {
    let open = 0;
    const seen: number[] = [];
    const retrying: LocalAuthConfig['transaction'] = async (fn) => {
      open++;
      try {
        await mem.transaction(async (tx) => { await fn(tx); throw new Error('serialization failure'); }).catch(() => {});
        return await mem.transaction(fn);
      } finally { open--; }
    };
    await restart({ transaction: (fn) => retrying(fn), onEvent: (e) => { events.push(e); seen.push(open); } });
    await setup();
    expect(events.map((e) => e.type)).toEqual(['setup_link.created', 'account.created']);
    expect(seen).toEqual([0, 0]);
  });

  it.each([
    ['异步失败', async () => { throw Object.assign(new Error(`insert failed: ${PW}`), { name: 'AuditError', code: 'P2002' }); }],
    ['同步抛错', () => { throw Object.assign(new Error(`insert failed: ${PW}`), { name: 'AuditError', code: 'P2002' }); }],
  ])('回调%s：初始化、邀请、重置照常成功，并记下是哪件事没记上（不带错误消息）', async (_name, onEvent) => {
    await restart({ onEvent });
    const admin = await setup();
    expect(await works(admin)).toBe(true);
    const { cookie, account } = await member(admin);
    expect(await works(cookie)).toBe(true);
    const { code } = (await post(`accounts/${account.id}/reset-link`, admin, undefined, 201)).json();
    await post('reset', undefined, { code, password: PW2 });
    expect((await login('m@example.com', PW2)).statusCode).toBe(200);
    const failed = logs.filter((l) => l.includes('onEvent failed'));
    expect(failed).toHaveLength(6);
    expect(failed.at(-1)).toBe(`[glint-auth-local] onEvent failed: type=password.reset actor=${account.userId} target=${account.userId} AuditError P2002`);
    expect(failed.join()).not.toContain(PW);
  });
});

it('purgeExpired 清理过期会话、码与限流记录', async () => {
  await setup();
  await login('x@example.com', 'wrong');
  tick(100 * 24 * 60 * MIN);
  await auth.purgeExpired();
  expect([mem.sessions.size, mem.codes.size, mem.throttles.size, mem.sources.size]).toEqual([0, 0, 0, 0]);
});
