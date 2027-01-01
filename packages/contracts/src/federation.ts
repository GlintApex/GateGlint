/** 社交登录（联邦）常量：Gate 与 SDK 共用。Microsoft 为预留，Gate 目前不注册该 provider */
export const FEDERATION_PROVIDERS = ['google', 'github', 'microsoft'] as const;
export type FederationProvider = (typeof FEDERATION_PROVIDERS)[number];

/** `(issuer, subject)` 中 issuer 的取值；microsoft 按租户（`https://login.microsoftonline.com/{tid}/v2.0`），故不在此表 */
export const FEDERATION_ISSUERS = {
  google: 'https://accounts.google.com',
  github: 'https://github.com',
} as const;

/** Google ID Token 的 iss 有带/不带 https:// 两种写法，统一规范化；其他值返回 null（视为校验失败） */
export function normalizeGoogleIssuer(iss: string): string | null {
  return iss === 'accounts.google.com' || iss === FEDERATION_ISSUERS.google ? FEDERATION_ISSUERS.google : null;
}

/** 授权请求的 `screen_hint` 只允许这些值（SDK `login({ screen })` 透传） */
export const SCREEN_HINTS = ['signup'] as const;
export type ScreenHint = (typeof SCREEN_HINTS)[number];
export const isScreenHint = (v: unknown): v is ScreenHint => typeof v === 'string' && (SCREEN_HINTS as readonly string[]).includes(v);
