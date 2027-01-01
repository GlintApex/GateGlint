import { ApiError } from '@glintapex/auth-web';

export type LocalRole = 'admin' | 'member';
/** id 等于 GlintMe.user.glintId；时间为 ISO 字符串 */
export interface LocalAccount { id: string; userId: string; email: string; name: string; role: LocalRole; disabled: boolean; lastLoginAt: string | null }
export interface LocalInvite { id: string; email: string; role: LocalRole; expiresAt: string }
/** url 里有一次性码，只在创建时返回一次：不要保存，也不要写进日志 */
export interface LocalLink { id: string; url: string; expiresAt: string }

export type LocalAuthClient = ReturnType<typeof createLocalAuthClient>;

/**
 * 内置账号（@glintapex/auth-local）接口的客户端。与 auth-web 的 createApiClient 的区别：401 不跳转登录页，
 * 而是与其它错误一样抛 ApiError(status, body)，因为登录接口本身就用 401 表示账号或密码不对。网络故障为 ApiError(0)。
 */
export function createLocalAuthClient(opts: { /** 认证路由的路径，默认 '/auth' */ authBase?: string; fetchImpl?: typeof fetch } = {}) {
  const base = `${(opts.authBase ?? '/auth').replace(/\/+$/, '')}/local`;
  const doFetch = opts.fetchImpl ?? ((...a: Parameters<typeof fetch>) => fetch(...a));
  async function call<T>(method: 'GET' | 'POST', path: string, body?: unknown): Promise<T> {
    let res: Response;
    try {
      res = await doFetch(`${base}${path}`, {
        method,
        credentials: 'include',
        headers: body === undefined ? {} : { 'content-type': 'application/json' },
        body: body === undefined ? undefined : JSON.stringify(body),
      });
    } catch {
      throw new ApiError(0, null);
    }
    const data: unknown = await res.json().catch(() => null);
    if (!res.ok) throw new ApiError(res.status, data);
    return data as T;
  }
  const post = async (path: string, body?: unknown): Promise<void> => { await call('POST', path, body); };
  const account = (id: string) => `/accounts/${encodeURIComponent(id)}`;

  return {
    status: () => call<{ setupRequired: boolean }>('GET', '/status'),
    setup: (b: { code: string; email: string; name: string; password: string }) => post('/setup', b),
    signIn: (b: { email: string; password: string }) => post('/login', b),
    changePassword: (b: { currentPassword: string; newPassword: string }) => post('/password', b),
    resetPassword: (b: { code: string; password: string }) => post('/reset', b),
    inspectInvite: (code: string) => call<{ email: string; orgName: string; expiresAt: string }>('POST', '/invites/inspect', { code }),
    acceptInvite: (b: { code: string; name: string; password: string }) => post('/invites/accept', b),

    // 以下只有管理员能调用
    listAccounts: async () => (await call<{ accounts: LocalAccount[] }>('GET', '/accounts')).accounts,
    disableAccount: (id: string) => post(`${account(id)}/disable`),
    enableAccount: (id: string) => post(`${account(id)}/enable`),
    setRole: (id: string, role: LocalRole) => post(`${account(id)}/role`, { role }),
    createResetLink: (id: string) => call<LocalLink>('POST', `${account(id)}/reset-link`),
    listInvites: async () => (await call<{ invites: LocalInvite[] }>('GET', '/invites')).invites,
    createInvite: (b: { email: string; role: LocalRole }) => call<LocalLink>('POST', '/invites', b),
    revokeInvite: (id: string) => post(`/invites/${encodeURIComponent(id)}/revoke`),
  };
}
