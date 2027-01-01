export class ApiError extends Error {
  constructor(public readonly status: number, public readonly body: unknown) {
    super(`API ${status}`);
  }
}

export const DEFAULT_AUTH_BASE = '/auth';
const trimBase = (authBase: string) => authBase.replace(/\/+$/, '');

export interface LoginUrlOptions {
  returnTo?: string;
  /** 认证路由的路径，默认 '/auth' */
  authBase?: string;
  /** 'signup'：直接进入 Gate 的注册页（Gate 未为该 App 开放自助注册时显示普通登录页） */
  screen?: 'signup';
}

/**
 * 登录地址；authBase 为认证路由的路径（API 部署在 /api 下时为 '/api/auth'）。
 * 也可传对象：`loginUrl({ returnTo, screen: 'signup' })`。
 */
export function loginUrl(returnToOrOpts?: string | LoginUrlOptions, authBase: string = DEFAULT_AUTH_BASE): string {
  const o: LoginUrlOptions = typeof returnToOrOpts === 'object' ? returnToOrOpts : { returnTo: returnToOrOpts, authBase };
  const returnTo = o.returnTo ?? window.location.pathname + window.location.search;
  const screen = o.screen === 'signup' ? '&screen=signup' : '';
  return `${trimBase(o.authBase ?? DEFAULT_AUTH_BASE)}/login?returnTo=${encodeURIComponent(returnTo)}${screen}`;
}

let redirecting = false;

/** 仅测试使用：重置并发跳转保护 */
export function __resetRedirectGuardForTests(): void {
  redirecting = false;
}

/** 并发的多个 401 只跳转一次；已在 authBase 路径下时不跳转，避免循环 */
export function redirectToLogin(authBase: string = DEFAULT_AUTH_BASE): void {
  if (redirecting || window.location.pathname.startsWith(`${trimBase(authBase)}/`)) return;
  redirecting = true;
  window.location.assign(loginUrl(undefined, authBase));
}

/** 统一的 API 客户端：依赖 httpOnly 会话 cookie，不在浏览器保存任何凭证 */
export function createApiClient(opts: { baseUrl?: string; onUnauthorized?: () => void; fetchImpl?: typeof fetch; /** 默认 '/auth'；用于默认的 401 跳转 */ authBase?: string } = {}) {
  const doFetch = opts.fetchImpl ?? ((...a: Parameters<typeof fetch>) => fetch(...a));
  async function request<T>(method: string, path: string, body?: unknown): Promise<T> {
    const res = await doFetch(`${opts.baseUrl ?? ''}${path}`, {
      method,
      credentials: 'include',
      headers: body === undefined ? {} : { 'content-type': 'application/json' },
      body: body === undefined ? undefined : JSON.stringify(body),
    });
    if (res.status === 401) {
      if (opts.onUnauthorized) opts.onUnauthorized();
      else redirectToLogin(opts.authBase);
      throw new ApiError(401, null);
    }
    const data = res.status === 204 ? undefined : await res.json().catch(() => undefined);
    if (!res.ok) throw new ApiError(res.status, data);
    return data as T;
  }
  return {
    get: <T>(p: string) => request<T>('GET', p),
    post: <T>(p: string, b?: unknown) => request<T>('POST', p, b),
    put: <T>(p: string, b?: unknown) => request<T>('PUT', p, b),
    patch: <T>(p: string, b?: unknown) => request<T>('PATCH', p, b),
    delete: <T>(p: string) => request<T>('DELETE', p),
    /** 通用方法：DELETE 等需要请求体时使用；仅在 body !== undefined 时发送 content-type */
    request,
  };
}
