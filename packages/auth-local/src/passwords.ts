import { hash, verify } from '@node-rs/argon2';

// 与 GateGlint 共用：Gate 的登录也走这里，改参数或策略会影响 Gate 线上行为
// OWASP 推荐的 argon2id 参数（@node-rs/argon2 默认算法即 argon2id）
const ARGON = { memoryCost: 19456, timeCost: 2, parallelism: 1 };

export function hashPassword(pw: string): Promise<string> {
  return hash(pw, ARGON);
}

export async function verifyHash(h: string, pw: string): Promise<boolean> {
  try { return await verify(h, pw); } catch { return false; }
}

export type PasswordProblem = 'password_too_short' | 'password_too_long';

export function validatePasswordPolicy(pw: string): PasswordProblem | null {
  if (pw.length < 10) return 'password_too_short';
  if (pw.length > 256) return 'password_too_long';
  return null;
}

let dummyHash: Promise<string> | null = null;
/** 用户不存在时也做一次等价计算，避免通过响应时间枚举账号 */
export async function burnPasswordTime(pw: string): Promise<void> {
  dummyHash ??= hashPassword('dummy-password-for-timing');
  await verifyHash(await dummyHash, pw);
}
