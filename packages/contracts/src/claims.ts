/** App 向 Gate 请求的 scope；glint scope 携带 glint_orgs */
export const GLINT_SCOPES = 'openid email profile glint';

/**
 * scope → claim 映射：Gate 签发 ID Token / userinfo 时只输出所请求 scope 对应的 claim（与 Gate 的 oidc-provider 配置同源）。
 * 供各 App 的测试按真实映射签发 token。amr 挂在 openid 下（RFC 8176）。
 */
export const SCOPE_CLAIMS = {
  openid: ['sub', 'amr'],
  email: ['email', 'email_verified'],
  profile: ['name', 'picture'],
  glint: ['glint_orgs', 'glint_platform_admin'],
} as const satisfies Record<string, readonly (keyof GlintIdTokenClaims)[]>;
export type GlintScope = keyof typeof SCOPE_CLAIMS;

export interface GlintOrgClaim {
  id: string;
  slug: string;
  name: string;
  /** 组织 logo 绝对地址（可选；旧版 SDK 忽略）。Gate 下发时无 logo 为 null；缺失表示"未提供"（SDK 不改动已存值） */
  logo?: string | null;
  /** 该用户在组织中的 Gate 角色 owner/admin/member（可选；非 App 内角色；解析方对未知值宽容） */
  role?: string;
}

export interface GlintIdTokenClaims {
  sub: string;
  email: string;
  email_verified: boolean;
  name: string;
  picture?: string;
  sid?: string;
  /** 只包含该用户对当前 App 有开通的 Org；非 Gate 的 IdP 不提供此 claim */
  glint_orgs?: GlintOrgClaim[];
  /** 可选（0.7.5）：Gate 平台管理员（用它授权时须同时校验 amr 含 mfa） */
  glint_platform_admin?: boolean;
  /** 可选（0.7.5）：RFC 8176 认证方式，如 ['pwd','otp','mfa']、['fed','otp','mfa']；含第二因素时必含 'mfa' */
  amr?: string[];
}

/** 邮箱规范化：去空白 + 转小写。所有存取邮箱的地方必须经过它 */
export function normalizeEmail(email: string): string {
  return email.trim().toLowerCase();
}

/** App API `GET /auth/me` 的响应契约（auth-server 产出，auth-web 消费） */
export interface GlintMe {
  user: { glintId: string; email: string; name: string; picture: string | null };
  /**
   * logo / role 为可选展示字段（向后兼容）：来自 glint_orgs 的 logo 与 role；
   * 未下发时消费方降级为首字母色块、不显示角色。
   */
  orgs: { id: string; gateOrgId: string; name: string; logo?: string | null; role?: string }[];
}
