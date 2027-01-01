/**
 * returnTo 站内路径校验（登录后回跳目标）。
 * 与 @glintapex/auth-web 的 safeTarget 的关系：auth-web 的 safeTarget 另外放行绝对 http(s) URL
 * （用于 endSessionUrl），而 returnTo 只允许站内路径，所以这里是更严格的子集；
 * 站内路径部分的判定（以 / 开头、拒绝 // 与 /\）与其一致。
 */
// eslint-disable-next-line no-control-regex
const CONTROL = /[\u0000-\u001f\u007f]/;

/** 只接受站内路径；其余一律回落为 '/' */
export function safeReturnTo(raw: string | null | undefined): string {
  if (!raw) return '/';
  if (!raw.startsWith('/') || raw.startsWith('//') || raw.startsWith('/\\')) return '/';
  if (CONTROL.test(raw)) return '/';
  // 纵深防御：按相对 URL 解析后若落到别的源（或带协议）也拒绝
  try {
    if (new URL(raw, 'https://h.invalid').origin !== 'https://h.invalid') return '/';
  } catch {
    return '/';
  }
  return raw;
}

/** 公开首页地址：returnTo 为 '/'（或不合法）时不带参数 */
export function landingUrl(returnTo?: string): string {
  const safe = safeReturnTo(returnTo);
  return safe === '/' ? '/' : `/?returnTo=${encodeURIComponent(safe)}`;
}
