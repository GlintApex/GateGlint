export const LOGIN_MODES = ['local', 'oidc', 'gate'] as const;
export type LoginMode = (typeof LOGIN_MODES)[number];

export interface LoginModeInput {
  /** 部署者写明的登录方式；空 = 没写 */
  mode?: string | null;
  issuer?: string | null;
  clientId?: string | null;
  clientSecret?: string | null;
}

/**
 * 登录方式只由配置决定，启动时算一次。配置有误一律抛错（拒绝启动），绝不猜测，也不会因为登录服务连不上而改用本地账号。
 * 没写方式但三项 OIDC 配置齐全 = 现有部署，照旧按 gate。
 */
export function resolveLoginMode(input: LoginModeInput): LoginMode {
  const mode = input.mode?.trim() || null;
  if (mode !== null && !(LOGIN_MODES as readonly string[]).includes(mode)) {
    throw new Error(`Unknown login mode "${mode}": use one of ${LOGIN_MODES.join(', ')}`);
  }
  if (mode === 'local') return 'local';
  const missing = (['issuer', 'clientId', 'clientSecret'] as const).filter((k) => !input[k]?.trim());
  if (missing.length === 0) return (mode as LoginMode | null) ?? 'gate';
  if (mode === null && missing.length === 3) throw new Error(`No login mode configured: set it explicitly to one of ${LOGIN_MODES.join(', ')}`);
  throw new Error(`Login mode "${mode ?? 'gate'}" is missing configuration: ${missing.join(', ')}`);
}
