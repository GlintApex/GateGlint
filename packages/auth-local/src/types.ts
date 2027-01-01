import type { GlintAuthPorts } from '@glintapex/auth-server';

/** 本地账号在 (issuer, sub) 里的 issuer；写进数据库，不可更改 */
export const LOCAL_ISSUER = 'urn:glint:local';

export type LocalRole = 'admin' | 'member';
export type CodeKind = 'invite' | 'reset' | 'setup';

export interface LocalAccount {
  /** = User.sub */
  id: string;
  /** 产品自己的 User.id */
  userId: string;
  email: string;
  name: string;
  role: LocalRole;
  passwordHash: string;
  passwordChangedAt: Date;
  lastLoginAt: Date | null;
  disabledAt: Date | null;
}

export interface LocalCode {
  id: string;
  kind: CodeKind;
  codeHash: string;
  accountId: string | null;
  email: string | null;
  role: LocalRole | null;
  createdBy: string | null;
  expiresAt: Date;
}

export interface ThrottlePolicy {
  /** 前多少次失败不封禁 */
  free: number;
  /** 单次封禁的上限（秒）；从 1 秒起每次翻倍 */
  maxBlockSec: number;
  /** 多久没有失败就重新计数 */
  decayMs: number;
}

/**
 * 账号数据的存储端口；`@glintapex/auth-local/prisma` 提供实现。
 * 返回 boolean 的写操作都是"条件更新"：条件不成立返回 false 且不改动，并发时最多一个返回 true。
 */
export interface LocalAuthStore {
  /** 在当前事务里取得独占锁（到事务结束），使账号与管理员集合的变更串行 */
  lock(): Promise<void>;

  countAccounts(): Promise<number>;
  /** role = admin 且未停用 */
  countActiveAdmins(): Promise<number>;
  findAccount(by: { id: string } | { email: string } | { userId: string }): Promise<LocalAccount | null>;
  listAccounts(): Promise<LocalAccount[]>;
  /** 邮箱已存在返回 false；不得让所在事务失效 */
  insertAccount(a: LocalAccount): Promise<boolean>;
  /** 仅当账号未停用（给了 expectedHash 时，且当前哈希仍等于它）才更新 */
  setPassword(id: string, passwordHash: string, now: Date, expectedHash?: string): Promise<boolean>;
  /** 仅当账号未停用且哈希仍等于 expectedHash 才更新 lastLoginAt；持有该行的锁到事务结束 */
  touchLogin(id: string, expectedHash: string, now: Date): Promise<boolean>;
  setDisabledAt(id: string, at: Date | null): Promise<void>;
  setRole(id: string, role: LocalRole): Promise<void>;
  deleteAccount(id: string): Promise<void>;

  insertCode(c: LocalCode): Promise<void>;
  /** 可用的码：未使用、未作废、未过期 */
  findCode(kind: CodeKind, codeHash: string, now: Date): Promise<LocalCode | null>;
  /** 仅当仍可用才标记为已使用 */
  consumeCode(id: string, now: Date): Promise<boolean>;
  /** 作废符合条件的全部未使用的码，返回数量 */
  revokeCodes(where: { id?: string; kind?: CodeKind; accountId?: string; email?: string; createdBy?: string }, now: Date): Promise<number>;
  listCodes(kind: CodeKind, now: Date): Promise<LocalCode[]>;

  /** 原子地记一次失败；onlyIfUnblocked 时，若正被封禁则不改动并返回 null */
  bumpThrottle(key: string, policy: ThrottlePolicy, now: Date, onlyIfUnblocked?: boolean): Promise<{ failures: number; blockedUntil: Date | null } | null>;
  /** 各 key 中最晚的封禁结束时刻；都没被封禁返回 null */
  blockedUntil(keys: string[], now: Date): Promise<Date | null>;
  resetThrottle(keys: string[]): Promise<void>;
  rememberSource(id: string, now: Date): Promise<void>;
  knowsSource(id: string, since: Date): Promise<boolean>;

  /** 删除过期数据 */
  purge(before: { codes: Date; throttles: Date; sources: Date }): Promise<void>;
}

export type DeprovisionReason = 'disabled' | 'credentials_changed';

export interface LocalAuthPorts extends Omit<GlintAuthPorts, 'onDeprovisioned'> {
  local: LocalAuthStore;
  /**
   * 必须实现，且幂等。disabled：账号被停用，撤销此人的全部 API 令牌和节点。
   * credentials_changed：密码被修改或重置，撤销 API 令牌（与接 Gate 时 user.credentials_changed 事件的效果一致）。
   */
  onDeprovisioned(userId: string, reason: DeprovisionReason): Promise<void>;
  /** 换登录方式时用：把用户 / 组织改挂到新的身份上，本地 id 不变。只有 createAccountLinker 需要 */
  relinkUser?(userId: string, identity: { issuer: string; sub: string }): Promise<void>;
  relinkOrg?(orgId: string, identity: { issuer: string; gateOrgId: string }): Promise<void>;
}

interface AccountRef {
  /** 产品自己的 User.id */
  userId: string;
  /** 账号 id，等于 User.sub */
  accountId: string;
}

/** 发生了什么、对象是谁。只有 id、角色和被邀请的邮箱；绝不含密码、一次性码、链接或任何哈希 */
export type LocalAuthChange =
  /** 命令行生成了初始化链接 */
  | { type: 'setup_link.created'; setupLinkId: string }
  /** 创建了账号。inviteId 为 null 表示用初始化链接创建的首个管理员 */
  | ({ type: 'account.created'; role: LocalRole; inviteId: string | null } & AccountRef)
  | ({ type: 'account.disabled' } & AccountRef)
  | ({ type: 'account.enabled' } & AccountRef)
  | ({ type: 'account.role_changed'; role: LocalRole; previousRole: LocalRole } & AccountRef)
  /** 本人用当前密码修改 */
  | ({ type: 'password.changed' } & AccountRef)
  /** 用重置链接设了新密码；resetLinkId 对应 reset_link.created，可查到链接是谁生成的 */
  | ({ type: 'password.reset'; resetLinkId: string } & AccountRef)
  | ({ type: 'reset_link.created'; resetLinkId: string } & AccountRef)
  | { type: 'invite.created'; inviteId: string; email: string; role: LocalRole }
  | { type: 'invite.revoked'; inviteId: string };

export type LocalAuthEvent = LocalAuthChange & {
  at: Date;
  /** 操作者的 User.id；null 表示在服务器命令行上操作。用链接创建账号或重置密码时，是该账号本人 */
  actorUserId: string | null;
  /** 产品自己的组织 id；还没有创建组织时为 null */
  orgId: string | null;
};

/** 在一个数据库事务里执行 fn，传入绑定到该事务的端口；fn 抛错必须回滚 */
export type RunInTransaction = <T>(fn: (tx: LocalAuthPorts) => Promise<T>) => Promise<T>;

/** 可以直接返回给客户端的错误：code 为英文 snake_case */
export class LocalAuthError extends Error {
  constructor(readonly status: number, readonly code: string, readonly details: Record<string, unknown> = {}) {
    super(code);
    this.name = 'LocalAuthError';
  }
}
