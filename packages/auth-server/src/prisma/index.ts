import type { AccessStore, SessionRecord, SessionStore } from '../types.js';

// 结构类型：与 Prisma 生成的 delegate 兼容，SDK 不依赖 App 的 @prisma/client
export interface AppSessionDelegate {
  create(args: { data: SessionRecord }): Promise<unknown>;
  findUnique(args: { where: { id: string } }): Promise<SessionRecord | null>;
  deleteMany(args: { where: { id?: string; userId?: string; issuer?: string; gateSid?: string; expiresAt?: { lt: Date } } }): Promise<{ count: number }>;
}

export interface GlintOrgAccessDelegate {
  findMany(args: { where: { userId: string }; select: { orgId: true; role?: true } }): Promise<{ orgId: string; role?: string | null }[]>;
  deleteMany(args: { where: { userId: string; orgId?: string | { notIn: string[] } } }): Promise<{ count: number }>;
  upsert(args: { where: { userId_orgId: { userId: string; orgId: string } }; create: { userId: string; orgId: string; role?: string }; update: { role?: string } }): Promise<unknown>;
}

/**
 * opts.idToken = true：同时保存登录时的 ID Token（需在 App 会话表上增加可选列 `idToken String?`），
 * 登出时作为 id_token_hint，Gate 不再弹登出确认页。默认 false，未迁移 schema 的 App 升级 SDK 后行为不变。
 */
export function prismaSessionStore(d: AppSessionDelegate, opts: { idToken?: boolean } = {}): SessionStore {
  const withIdToken = opts.idToken === true;
  return {
    async create(r) {
      const { idToken, ...base } = r;
      await d.create({ data: withIdToken ? { ...base, idToken: idToken ?? null } : base });
    },
    async find(id) {
      const r = await d.findUnique({ where: { id } });
      return r ? { id: r.id, userId: r.userId, issuer: r.issuer, gateSid: r.gateSid, expiresAt: r.expiresAt, ...(withIdToken ? { idToken: r.idToken ?? null } : {}) } : null;
    },
    async delete(id) { await d.deleteMany({ where: { id } }); },
    async deleteByGateSid(issuer, gateSid) { return (await d.deleteMany({ where: { issuer, gateSid } })).count; },
    async deleteByUser(userId) { return (await d.deleteMany({ where: { userId } })).count; },
    async deleteExpired(before) { return (await d.deleteMany({ where: { expiresAt: { lt: before } } })).count; },
  };
}

/**
 * opts.roles = true：同时持久化组织角色（需在 GlintOrgAccess 上增加可选列 `role String?`）。
 * 默认 false，未迁移 schema 的 App 升级 SDK 后行为不变。
 */
export function prismaAccessStore(d: GlintOrgAccessDelegate, opts: { roles?: boolean } = {}): AccessStore {
  const withRoles = opts.roles === true;
  const add = async (userId: string, orgId: string, role?: string) => {
    const r = withRoles && role ? { role } : {};
    await d.upsert({ where: { userId_orgId: { userId, orgId } }, create: { userId, orgId, ...r }, update: r });
  };
  const store: AccessStore = {
    async replace(userId, orgIds, roles) {
      await d.deleteMany({ where: { userId, orgId: { notIn: orgIds } } });
      for (const orgId of orgIds) await add(userId, orgId, roles?.[orgId]);
    },
    add,
    async remove(userId, orgId) { await d.deleteMany({ where: { userId, orgId } }); },
    async list(userId) { return (await d.findMany({ where: { userId }, select: { orgId: true } })).map((r) => r.orgId); },
  };
  if (withRoles) {
    store.roles = async (userId) => {
      const rows = await d.findMany({ where: { userId }, select: { orgId: true, role: true } });
      return Object.fromEntries(rows.flatMap((r) => (r.role ? [[r.orgId, r.role] as const] : [])));
    };
  }
  return store;
}
