import type { ThrottlePolicy } from '../types.js';

/** 结构类型：PrismaClient 与事务客户端都满足 */
export interface RawQueryClient { $queryRawUnsafe<T = unknown>(query: string, ...values: unknown[]): Promise<T> }

// 与 GateGlint 共用：Gate 的 login_throttles 与本包的 glint_local_throttles 列相同。改这条语句会影响 Gate 的登录限流。
/**
 * 原子地记一次尝试：单条 INSERT ... ON CONFLICT DO UPDATE，按 decayMs 衰减，并按新计数算 blockedUntil
 * （超出 free 后从 1 秒起每次翻倍，上限 maxBlockSec）。
 * onlyIfUnblocked：该 key 正处于封禁期时不改动任何列并返回 null。
 *
 * table 只能是代码里的常量，不得来自输入。
 */
export async function bumpThrottleRow(
  db: RawQueryClient, table: string, key: string, policy: ThrottlePolicy, now: Date, onlyIfUnblocked = false,
): Promise<{ failures: number; blockedUntil: Date | null } | null> {
  if (!/^[a-z_]+$/.test(table)) throw new Error('bumpThrottleRow: invalid table name');
  // 时间列为 timestamp(3) without time zone，按 UTC 存储
  const at = `($2::timestamptz AT TIME ZONE 'UTC')`;
  const failures = `(CASE WHEN ${table}."lastFailureAt" < ($3::timestamptz AT TIME ZONE 'UTC') THEN 1 ELSE ${table}.failures + 1 END)`;
  const rows = await db.$queryRawUnsafe<{ failures: number; blockedUntil: Date | null }[]>(
    `INSERT INTO ${table} ("key", failures, "lastFailureAt", "blockedUntil")
     VALUES ($1, 1, ${at}, CASE WHEN 1 - $4::int > 0 THEN ${at} + make_interval(secs => 1) END)
     ON CONFLICT ("key") DO UPDATE SET
       failures = ${failures},
       "lastFailureAt" = ${at},
       "blockedUntil" = CASE WHEN ${failures} - $4::int > 0
         THEN ${at} + make_interval(secs => LEAST(power(2, LEAST(${failures} - $4::int - 1, 30)), $5::int))
         ELSE NULL END
     ${onlyIfUnblocked ? `WHERE ${table}."blockedUntil" IS NULL OR ${table}."blockedUntil" <= ${at}` : ''}
     RETURNING failures, "blockedUntil"`,
    key, now, new Date(now.getTime() - policy.decayMs), policy.free, policy.maxBlockSec,
  );
  return rows[0] ?? null;
}
