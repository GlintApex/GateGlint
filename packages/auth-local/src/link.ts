import { normalizeEmail } from '@glintapex/contracts';
import { LOCAL_ISSUER, LocalAuthError, type RunInTransaction } from './types.js';

export type AccountLinker = ReturnType<typeof createAccountLinker>;

/**
 * 从本地账号换到 OIDC / Gate：由管理员在命令行逐个指定"这个本地账号 = 登录服务里的哪个人"。
 * 只认管理员给出的 (issuer, sub)，绝不按邮箱自动匹配：登录服务里的邮箱可能是别人注册或改成的。
 * 不检查调用者身份，不要接到 HTTP 上。任何登录方式下都可以调用。
 */
export function createAccountLinker(config: { transaction: RunInTransaction; now?: () => Date }) {
  const now = config.now ?? (() => new Date());
  // 与 auth-server 写入端口的形式一致（不带末尾斜杠），否则登录时会对不上
  const external = (issuer: string) => {
    const v = issuer.trim().replace(/\/+$/, '');
    if (!/^https?:\/\/./.test(v)) throw new LocalAuthError(400, 'invalid_request', { field: 'issuer' });
    return v;
  };

  return {
    /** 把用户改挂到 (issuer, sub)：产品里的用户 id 不变，数据与角色都保留；本地账号随之删除，不能再用密码登录 */
    async linkAccount(input: { email: string; issuer: string; sub: string }): Promise<{ userId: string }> {
      const issuer = external(input.issuer);
      const sub = input.sub.trim();
      if (!sub) throw new LocalAuthError(400, 'invalid_request', { field: 'sub' });
      return config.transaction(async (tx) => {
        if (!tx.relinkUser) throw new Error('linkAccount: the relinkUser port is not implemented');
        await tx.local.lock();
        const a = await tx.local.findAccount({ email: normalizeEmail(input.email) });
        if (!a) throw new LocalAuthError(404, 'not_found');
        // SDK 登录会清除停用标记：把停用的账号挂过去等于替他恢复
        if (a.disabledAt) throw new LocalAuthError(409, 'account_disabled');
        if (await tx.users.findUserId(issuer, sub)) throw new LocalAuthError(409, 'identity_taken');
        await tx.relinkUser(a.userId, { issuer, sub });
        await tx.local.revokeCodes({ accountId: a.id }, now());
        await tx.local.revokeCodes({ createdBy: a.id }, now());
        await tx.local.deleteAccount(a.id);
        await tx.sessions.deleteByUser(a.userId);
        return { userId: a.userId };
      });
    },

    /** 组织同样以 (issuer, gateOrgId) 识别：不改挂的话，换登录方式后会建出一个新的空组织 */
    async linkOrg(input: { localOrgId?: string; issuer: string; gateOrgId: string }): Promise<{ orgId: string }> {
      const issuer = external(input.issuer);
      return config.transaction(async (tx) => {
        if (!tx.relinkOrg) throw new Error('linkOrg: the relinkOrg port is not implemented');
        await tx.local.lock();
        const orgId = await tx.users.findOrgId(LOCAL_ISSUER, input.localOrgId ?? 'default');
        if (!orgId) throw new LocalAuthError(404, 'not_found');
        if (await tx.users.findOrgId(issuer, input.gateOrgId)) throw new LocalAuthError(409, 'identity_taken');
        await tx.relinkOrg(orgId, { issuer, gateOrgId: input.gateOrgId });
        return { orgId };
      });
    },
  };
}
