import net from 'node:net';
import { sha256 } from '@glintapex/contracts';
import { LocalAuthError, type LocalAuthStore, type ThrottlePolicy } from './types.js';

export const DECAY_MS = 60 * 60_000;
const MAX_BLOCK_SEC = 15 * 60;
/** 登录成功过的来源多久之内算"认识" */
export const KNOWN_SOURCE_MS = 90 * 86_400_000;

/**
 * 三层登录限流：
 * - pair：同一来源对同一账号。最严，只影响发起者自己；
 * - ip：同一来源对所有账号；
 * - account：所有来源对同一账号，防分布式猜测。它会波及账号主人，所以阈值高、单次最多封 60 秒，
 *   并且主人登录成功过的来源不受它限制，别人无法靠它把主人长期锁在外面。
 */
export const POLICIES = {
  pair: { free: 5, maxBlockSec: MAX_BLOCK_SEC, decayMs: DECAY_MS },
  ip: { free: 20, maxBlockSec: MAX_BLOCK_SEC, decayMs: DECAY_MS },
  account: { free: 50, maxBlockSec: 60, decayMs: DECAY_MS },
  /** 已登录用户改密码时校验原密码 */
  current: { free: 5, maxBlockSec: MAX_BLOCK_SEC, decayMs: DECAY_MS },
  /** 无效的邀请 / 重置 / 初始化码，按来源 */
  code: { free: 20, maxBlockSec: MAX_BLOCK_SEC, decayMs: DECAY_MS },
} satisfies Record<string, ThrottlePolicy>;
export type ThrottleScope = keyof typeof POLICIES;

/** IPv6 用户通常拿到整个 /64，按前 64 位归并，否则换地址即可绕过；IPv4 映射地址按 IPv4 */
export function sourceOf(ip: string): string {
  const addr = ip.replace(/%.*$/, '');
  const mapped = /^::ffff:(\d+\.\d+\.\d+\.\d+)$/i.exec(addr);
  if (mapped) return mapped[1]!;
  if (!net.isIPv6(addr)) return addr;
  const [head = '', tail] = new URL(`http://[${addr}]`).hostname.slice(1, -1).split('::');
  const left = head ? head.split(':') : [];
  const right = tail ? tail.split(':') : [];
  const groups = tail === undefined ? left : [...left, ...Array<string>(8 - left.length - right.length).fill('0'), ...right];
  return `${groups.slice(0, 4).join(':')}::/64`;
}

/** 键只含哈希：不把邮箱、IP 明文写进限流表 */
export const throttleKey = (scope: ThrottleScope, ...parts: string[]) => `${scope}:${sha256(parts.join('\n'))}`;
export const sourceId = (email: string, ip: string) => sha256(`${email}\n${sourceOf(ip)}`);

const tooMany = (until: Date, now: Date) =>
  new LocalAuthError(429, 'too_many_attempts', { retryAfterSec: Math.max(1, Math.ceil((until.getTime() - now.getTime()) / 1000)) });

export async function assertNotBlocked(store: LocalAuthStore, keys: string[], now: Date): Promise<void> {
  const until = await store.blockedUntil(keys, now);
  if (until) throw tooMany(until, now);
}

/** 先记数再校验：并发突发也绕不过；被拒的尝试不计数、不延长封禁 */
export async function reserveAttempt(store: LocalAuthStore, scope: ThrottleScope, key: string, now: Date): Promise<void> {
  if (await store.bumpThrottle(key, POLICIES[scope], now, true)) return;
  throw tooMany((await store.blockedUntil([key], now)) ?? now, now);
}
