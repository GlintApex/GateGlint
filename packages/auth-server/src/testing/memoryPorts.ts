import { randomUUID } from 'node:crypto';
import type { GlintAuthPorts, LocalOrg, SessionRecord, ShadowUser } from '../types.js';

/** 内存版端口：用于 SDK 自测、示例 App、App 的单元测试 */
export function createMemoryPorts() {
  const users = new Map<string, ShadowUser>();
  const orgs = new Map<string, LocalOrg & { issuer: string }>();
  const roles = new Map<string, Map<string, string>>(); // userId → (orgId → role)
  const sessions = new Map<string, SessionRecord>();
  const access = new Map<string, Set<string>>();
  const pats = new Map<string, string>();
  const setOf = (u: string) => access.get(u) ?? access.set(u, new Set()).get(u)!;

  const ports: GlintAuthPorts = {
    users: {
      async upsertUser(i) {
        const existing = [...users.values()].find((u) => u.issuer === i.issuer && u.sub === i.sub);
        const id = existing?.id ?? randomUUID();
        users.set(id, { id, issuer: i.issuer, sub: i.sub, email: i.email, name: i.name, picture: i.picture, disabled: false });
        return id;
      },
      async getUser(id) { return users.get(id) ?? null; },
      async findUserId(issuer, sub) { return [...users.values()].find((u) => u.issuer === issuer && u.sub === sub)?.id ?? null; },
      async setDisabled(id, disabled) { const u = users.get(id); if (u) u.disabled = disabled; },
      async upsertOrg(i) {
        const existing = [...orgs.values()].find((o) => o.issuer === i.issuer && o.gateOrgId === i.gateOrgId);
        const id = existing?.id ?? randomUUID();
        // logo 缺失（undefined）= 不改；null = 清除
        orgs.set(id, { id, issuer: i.issuer, gateOrgId: i.gateOrgId, name: i.name, logo: i.logo === undefined ? existing?.logo ?? null : i.logo });
        return id;
      },
      async findOrgId(issuer, gateOrgId) { return [...orgs.values()].find((o) => o.issuer === issuer && o.gateOrgId === gateOrgId)?.id ?? null; },
      async getOrgs(ids) { return ids.flatMap((id) => { const o = orgs.get(id); return o ? [{ id: o.id, gateOrgId: o.gateOrgId, name: o.name, ...(o.logo ? { logo: o.logo } : {}) }] : []; }); },
    },
    sessions: {
      async create(r) { sessions.set(r.id, { ...r }); },
      async find(id) { return sessions.get(id) ?? null; },
      async delete(id) { sessions.delete(id); },
      async deleteByGateSid(issuer, sid) { let n = 0; for (const [k, s] of sessions) if (s.issuer === issuer && s.gateSid === sid) { sessions.delete(k); n++; } return n; },
      async deleteByUser(userId) { let n = 0; for (const [k, s] of sessions) if (s.userId === userId) { sessions.delete(k); n++; } return n; },
      async deleteExpired(before) { let n = 0; for (const [k, s] of sessions) if (s.expiresAt < before) { sessions.delete(k); n++; } return n; },
    },
    access: {
      async replace(u, ids, r) { access.set(u, new Set(ids)); const old = roles.get(u); roles.set(u, new Map(r ? Object.entries(r) : ids.flatMap((i) => (old?.has(i) ? [[i, old.get(i)!] as [string, string]] : [])))); },
      async add(u, id, role) { setOf(u).add(id); if (role) (roles.get(u) ?? roles.set(u, new Map()).get(u)!).set(id, role); },
      async remove(u, id) { setOf(u).delete(id); roles.get(u)?.delete(id); },
      async list(u) { return [...setOf(u)]; },
      async roles(u) { return Object.fromEntries(roles.get(u) ?? []); },
    },
    pats: { async resolve(token) { return pats.get(token) ?? null; } },
  };
  return { ports, users, orgs, sessions, access, pats };
}
