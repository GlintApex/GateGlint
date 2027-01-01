import type { CodeKind, LocalAccount, LocalAuthStore, LocalCode, LocalRole } from '../types.js';
import { bumpThrottleRow, type RawQueryClient } from './throttleSql.js';

export { bumpThrottleRow, type RawQueryClient } from './throttleSql.js';

// 结构类型：与 Prisma 生成的 delegate 兼容，本包不依赖 App 的 @prisma/client
type Row<T> = Omit<T, 'role' | 'kind'> & { role: string | null; kind?: string };
type AccountRow = Omit<LocalAccount, 'role'> & { role: string };
type Count = Promise<{ count: number }>;
type DateFilter = { gt?: Date; lt?: Date };

export interface LocalAccountDelegate {
  count(args: { where: { role?: string; disabledAt?: null } }): Promise<number>;
  findUnique(args: { where: { id: string } | { email: string } | { userId: string } }): Promise<AccountRow | null>;
  findMany(args: { orderBy: { email: 'asc' } }): Promise<AccountRow[]>;
  createMany(args: { data: AccountRow[]; skipDuplicates: true }): Count;
  updateMany(args: { where: { id: string; disabledAt?: null; passwordHash?: string }; data: Partial<Pick<AccountRow, 'passwordHash' | 'passwordChangedAt' | 'lastLoginAt' | 'disabledAt' | 'role'>> }): Count;
  deleteMany(args: { where: { id: string } }): Count;
}
export interface LocalCodeDelegate {
  create(args: { data: Row<LocalCode> & { kind: string } }): Promise<unknown>;
  findFirst(args: { where: { kind: string; codeHash: string; usedAt: null; revokedAt: null; expiresAt: DateFilter } }): Promise<(Row<LocalCode> & { kind: string }) | null>;
  findMany(args: { where: { kind: string; usedAt: null; revokedAt: null; expiresAt: DateFilter }; orderBy: { createdAt: 'desc' } }): Promise<(Row<LocalCode> & { kind: string })[]>;
  updateMany(args: { where: { id?: string; kind?: string; accountId?: string; email?: string; createdBy?: string; usedAt: null; revokedAt: null; expiresAt?: DateFilter }; data: { usedAt?: Date; revokedAt?: Date } }): Count;
  deleteMany(args: { where: { expiresAt: DateFilter } }): Count;
}
export interface LocalThrottleDelegate {
  findMany(args: { where: { key: { in: string[] }; blockedUntil: DateFilter } }): Promise<{ blockedUntil: Date | null }[]>;
  deleteMany(args: { where: { key?: { in: string[] }; lastFailureAt?: DateFilter } }): Count;
}
export interface LocalKnownSourceDelegate {
  upsert(args: { where: { id: string }; create: { id: string; lastSeenAt: Date }; update: { lastSeenAt: Date } }): Promise<unknown>;
  count(args: { where: { id: string; lastSeenAt: DateFilter } }): Promise<number>;
  deleteMany(args: { where: { lastSeenAt: DateFilter } }): Count;
}
/** PrismaClient 或交互式事务里的 tx（schema 已合并 glint-auth-local.prisma） */
export interface LocalAuthPrismaClient extends RawQueryClient {
  $executeRawUnsafe(query: string, ...values: unknown[]): Promise<number>;
  glintLocalAccount: LocalAccountDelegate;
  glintLocalCode: LocalCodeDelegate;
  glintLocalThrottle: LocalThrottleDelegate;
  glintLocalKnownSource: LocalKnownSourceDelegate;
}

/** 事务级咨询锁的键；GateGlint 用的是 7_310_001 – 7_310_003 */
const LOCK_KEY = 7_310_010;
const TABLE = 'glint_local_throttles';

const toAccount = (r: AccountRow): LocalAccount => ({
  id: r.id, userId: r.userId, email: r.email, name: r.name, role: r.role as LocalRole, passwordHash: r.passwordHash,
  passwordChangedAt: r.passwordChangedAt, lastLoginAt: r.lastLoginAt, disabledAt: r.disabledAt,
});
const toCode = (r: Row<LocalCode> & { kind: string }): LocalCode => ({
  id: r.id, kind: r.kind as CodeKind, codeHash: r.codeHash, accountId: r.accountId, email: r.email, role: r.role as LocalRole | null, createdBy: r.createdBy, expiresAt: r.expiresAt,
});

/** 需要 PostgreSQL，事务隔离级别为默认的 READ COMMITTED */
export function prismaLocalAuthStore(db: LocalAuthPrismaClient): LocalAuthStore {
  const usable = (now: Date) => ({ usedAt: null, revokedAt: null, expiresAt: { gt: now } });
  return {
    async lock() { await db.$executeRawUnsafe('SELECT pg_advisory_xact_lock($1::bigint)', LOCK_KEY); },

    countAccounts: () => db.glintLocalAccount.count({ where: {} }),
    countActiveAdmins: () => db.glintLocalAccount.count({ where: { role: 'admin', disabledAt: null } }),
    async findAccount(by) { const r = await db.glintLocalAccount.findUnique({ where: by }); return r && toAccount(r); },
    async listAccounts() { return (await db.glintLocalAccount.findMany({ orderBy: { email: 'asc' } })).map(toAccount); },
    // skipDuplicates（ON CONFLICT DO NOTHING）：重复时不报错，事务不会因此失效
    async insertAccount(a) { return (await db.glintLocalAccount.createMany({ data: [a], skipDuplicates: true })).count === 1; },
    async setPassword(id, passwordHash, now, expectedHash) {
      return (await db.glintLocalAccount.updateMany({ where: { id, disabledAt: null, ...(expectedHash === undefined ? {} : { passwordHash: expectedHash }) }, data: { passwordHash, passwordChangedAt: now } })).count === 1;
    },
    async touchLogin(id, expectedHash, now) { return (await db.glintLocalAccount.updateMany({ where: { id, disabledAt: null, passwordHash: expectedHash }, data: { lastLoginAt: now } })).count === 1; },
    async setDisabledAt(id, disabledAt) { await db.glintLocalAccount.updateMany({ where: { id }, data: { disabledAt } }); },
    async setRole(id, role) { await db.glintLocalAccount.updateMany({ where: { id }, data: { role } }); },
    async deleteAccount(id) { await db.glintLocalAccount.deleteMany({ where: { id } }); },

    async insertCode(c) { await db.glintLocalCode.create({ data: c }); },
    async findCode(kind, codeHash, now) { const r = await db.glintLocalCode.findFirst({ where: { kind, codeHash, ...usable(now) } }); return r && toCode(r); },
    async consumeCode(id, now) { return (await db.glintLocalCode.updateMany({ where: { id, ...usable(now) }, data: { usedAt: now } })).count === 1; },
    async revokeCodes(where, now) { return (await db.glintLocalCode.updateMany({ where: { ...where, usedAt: null, revokedAt: null }, data: { revokedAt: now } })).count; },
    async listCodes(kind, now) { return (await db.glintLocalCode.findMany({ where: { kind, ...usable(now) }, orderBy: { createdAt: 'desc' } })).map(toCode); },

    bumpThrottle: (key, policy, now, onlyIfUnblocked) => bumpThrottleRow(db, TABLE, key, policy, now, onlyIfUnblocked),
    async blockedUntil(keys, now) {
      const rows = await db.glintLocalThrottle.findMany({ where: { key: { in: keys }, blockedUntil: { gt: now } } });
      return rows.reduce<Date | null>((max, r) => (r.blockedUntil && (!max || r.blockedUntil > max) ? r.blockedUntil : max), null);
    },
    async resetThrottle(keys) { await db.glintLocalThrottle.deleteMany({ where: { key: { in: keys } } }); },
    async rememberSource(id, now) { await db.glintLocalKnownSource.upsert({ where: { id }, create: { id, lastSeenAt: now }, update: { lastSeenAt: now } }); },
    async knowsSource(id, since) { return (await db.glintLocalKnownSource.count({ where: { id, lastSeenAt: { gt: since } } })) > 0; },

    async purge(before) {
      await db.glintLocalCode.deleteMany({ where: { expiresAt: { lt: before.codes } } });
      await db.glintLocalThrottle.deleteMany({ where: { lastFailureAt: { lt: before.throttles } } });
      await db.glintLocalKnownSource.deleteMany({ where: { lastSeenAt: { lt: before.sources } } });
    },
  };
}
