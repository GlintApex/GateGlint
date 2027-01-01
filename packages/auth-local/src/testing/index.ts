import { createMemoryPorts } from '@glintapex/auth-server/testing';
import type { LocalAccount, LocalAuthPorts, LocalAuthStore, LocalCode, RunInTransaction } from '../types.js';

type StoredCode = LocalCode & { usedAt: Date | null; revokedAt: Date | null };

/** 内存版端口：用于本包自测与 App 的单元测试。事务串行执行，抛错时回滚 */
export function createMemoryLocalAuth() {
  const mem = createMemoryPorts();
  const accounts = new Map<string, LocalAccount>();
  const codes = new Map<string, StoredCode>();
  const throttles = new Map<string, { failures: number; lastFailureAt: Date; blockedUntil: Date | null }>();
  const sources = new Map<string, Date>();
  const deprovisioned: { userId: string; reason: string }[] = [];

  const open = (c: StoredCode, now: Date) => !c.usedAt && !c.revokedAt && c.expiresAt > now;
  const patch = (id: string, ok: (a: LocalAccount) => boolean, p: Partial<LocalAccount>) => {
    const a = accounts.get(id);
    if (!a || !ok(a)) return false;
    accounts.set(id, { ...a, ...p });
    return true;
  };
  const local: LocalAuthStore = {
    async lock() {},
    async countAccounts() { return accounts.size; },
    async countActiveAdmins() { return [...accounts.values()].filter((a) => a.role === 'admin' && !a.disabledAt).length; },
    async findAccount(by) {
      const [[k, v]] = Object.entries(by) as [[keyof LocalAccount, string]];
      return [...accounts.values()].find((a) => a[k] === v) ?? null;
    },
    async listAccounts() { return [...accounts.values()].sort((a, b) => a.email.localeCompare(b.email)); },
    async insertAccount(a) { if ([...accounts.values()].some((x) => x.email === a.email)) return false; accounts.set(a.id, { ...a }); return true; },
    async setPassword(id, passwordHash, now, expected) { return patch(id, (a) => !a.disabledAt && (expected === undefined || a.passwordHash === expected), { passwordHash, passwordChangedAt: now }); },
    async touchLogin(id, expected, now) { return patch(id, (a) => !a.disabledAt && a.passwordHash === expected, { lastLoginAt: now }); },
    async setDisabledAt(id, disabledAt) { patch(id, () => true, { disabledAt }); },
    async setRole(id, role) { patch(id, () => true, { role }); },
    async deleteAccount(id) { accounts.delete(id); },

    async insertCode(c) { codes.set(c.id, { ...c, usedAt: null, revokedAt: null }); },
    async findCode(kind, hash, now) { return [...codes.values()].find((c) => c.kind === kind && c.codeHash === hash && open(c, now)) ?? null; },
    async consumeCode(id, now) { const c = codes.get(id); if (!c || !open(c, now)) return false; codes.set(id, { ...c, usedAt: now }); return true; },
    async revokeCodes(where, now) {
      let n = 0;
      for (const c of codes.values()) {
        if (c.usedAt || c.revokedAt || Object.entries(where).some(([k, v]) => v !== undefined && c[k as keyof LocalCode] !== v)) continue;
        codes.set(c.id, { ...c, revokedAt: now });
        n++;
      }
      return n;
    },
    async listCodes(kind, now) { return [...codes.values()].filter((c) => c.kind === kind && open(c, now)); },

    async bumpThrottle(key, p, now, onlyIfUnblocked) {
      const t = throttles.get(key);
      if (onlyIfUnblocked && t?.blockedUntil && t.blockedUntil > now) return null;
      const failures = !t || t.lastFailureAt.getTime() < now.getTime() - p.decayMs ? 1 : t.failures + 1;
      const over = failures - p.free;
      const next = { failures, lastFailureAt: now, blockedUntil: over > 0 ? new Date(now.getTime() + Math.min(2 ** (over - 1), p.maxBlockSec) * 1000) : null };
      throttles.set(key, next);
      return next;
    },
    async blockedUntil(keys, now) {
      const until = keys.flatMap((k) => { const b = throttles.get(k)?.blockedUntil; return b && b > now ? [b.getTime()] : []; });
      return until.length ? new Date(Math.max(...until)) : null;
    },
    async resetThrottle(keys) { for (const k of keys) throttles.delete(k); },
    async rememberSource(id, now) { sources.set(id, now); },
    async knowsSource(id, since) { const at = sources.get(id); return at !== undefined && at > since; },
    async purge(before) {
      for (const [k, c] of codes) if (c.expiresAt < before.codes) codes.delete(k);
      for (const [k, t] of throttles) if (t.lastFailureAt < before.throttles) throttles.delete(k);
      for (const [k, at] of sources) if (at < before.sources) sources.delete(k);
    },
  };

  const ports: LocalAuthPorts = {
    users: mem.ports.users, sessions: mem.ports.sessions, access: mem.ports.access, pats: mem.ports.pats, local,
    async onDeprovisioned(userId, reason) { deprovisioned.push({ userId, reason }); for (const [t, u] of mem.pats) if (u === userId) mem.pats.delete(t); },
    async relinkUser(userId, identity) { Object.assign(mem.users.get(userId)!, identity); },
    async relinkOrg(orgId, identity) { Object.assign(mem.orgs.get(orgId)!, identity); },
  };

  const maps = [accounts, codes, mem.users, mem.orgs, mem.sessions, mem.access, mem.pats] as Map<string, unknown>[];
  let tail: Promise<unknown> = Promise.resolve();
  const transaction: RunInTransaction = (fn) => {
    const run = tail.then(async () => {
      const before = maps.map((m) => [...m].map(([k, v]) => [k, structuredClone(v)] as const));
      try { return await fn(ports); } catch (e) {
        maps.forEach((m, i) => { m.clear(); for (const [k, v] of before[i]!) m.set(k, v); });
        throw e;
      }
    });
    tail = run.catch(() => {});
    return run;
  };
  return { ports, transaction, accounts, codes, throttles, sources, deprovisioned, users: mem.users, orgs: mem.orgs, sessions: mem.sessions, access: mem.access, pats: mem.pats };
}
