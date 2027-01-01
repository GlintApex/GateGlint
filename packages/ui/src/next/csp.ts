// Glint 系列网页的 CSP 与安全头（服务端 / Edge 安全，纯函数）。
// 两层策略：
// - 强制（静态，可放进 next.config headers()）：只含不会误伤页面的指令——外链脚本白名单、object/base/frame-ancestors。
//   Next 15 的内联引导脚本没有 nonce 时必须 'unsafe-inline'，所以强制层挡的是外链脚本注入与插件/base 劫持。
// - Report-Only（每个请求一个 nonce，在 middleware 里下发）：nonce + 'strict-dynamic' 的严格版本，收集违例，
//   观察期没有误报后再切为强制。middleware 必须把 Report-Only 头同时写进**请求头**，Next 才会给内联脚本打上 nonce。

export interface GlintCspOptions {
  /** 额外允许的外链脚本源（如人机验证），会同时进入两层策略 */
  scriptSrc?: readonly string[];
  /** 额外允许的 iframe 源 */
  frameSrc?: readonly string[];
  /** 额外允许的 fetch / XHR / WebSocket 源 */
  connectSrc?: readonly string[];
  /** 违例上报地址（同源路径） */
  reportUri?: string;
  /** 开发模式（next dev 需要 eval） */
  dev?: boolean;
}

const join = (...parts: (string | readonly string[] | undefined | false)[]): string =>
  parts.flat().filter(Boolean).join(' ');

/** 强制层：静态，不含 nonce */
export function glintEnforcedCsp(o: GlintCspOptions = {}): string {
  return [
    `script-src ${join("'self'", "'unsafe-inline'", o.dev && "'unsafe-eval'", o.scriptSrc)}`,
    "object-src 'none'",
    "base-uri 'self'",
    "frame-ancestors 'none'",
  ].join('; ');
}

/** Report-Only 层：nonce + strict-dynamic；样式仍放行 inline（antd cssinjs 与主题变量 <style>），XSS 防护的重点在脚本 */
export function glintReportOnlyCsp(nonce: string, o: GlintCspOptions = {}): string {
  return [
    "default-src 'self'",
    `script-src ${join(`'nonce-${nonce}'`, "'strict-dynamic'", o.dev && "'unsafe-eval'")}`,
    "style-src 'self' 'unsafe-inline'",
    // 头像与组织 logo 可能来自联邦登录提供方或对象存储，图片不作为脚本执行面，放宽到 https
    "img-src 'self' data: blob: https:",
    "font-src 'self' data:",
    `connect-src ${join("'self'", o.connectSrc)}`,
    `frame-src ${join("'self'", o.frameSrc)}`,
    "object-src 'none'",
    "base-uri 'self'",
    "frame-ancestors 'none'",
    `report-uri ${o.reportUri ?? '/csp-report'}`,
  ].join('; ');
}

/** 每个请求一个 128 位随机 nonce（Edge 与 Node 都有 Web Crypto） */
export function glintCspNonce(): string {
  const bytes = new Uint8Array(16);
  crypto.getRandomValues(bytes);
  let s = '';
  for (const b of bytes) s += String.fromCharCode(b);
  return btoa(s);
}

/**
 * 与 CSP 无关的静态安全头（next.config headers() 用）。
 * 不加 Cross-Origin-Resource-Policy：组织 logo 等资源会被其他站点（含自建实例的 OIDC 客户端）以 <img> 跨站引用，
 * 浏览器对 no-cors 请求始终执行 CORP，加了会让这些图片失效。
 */
export const GLINT_SECURITY_HEADERS: readonly { key: string; value: string }[] = [
  { key: 'X-Content-Type-Options', value: 'nosniff' },
  { key: 'Permissions-Policy', value: 'camera=(), microphone=(), geolocation=(), payment=(), usb=(), interest-cohort=()' },
  { key: 'Cross-Origin-Opener-Policy', value: 'same-origin' },
];

/** 违例报告里只取这些字段记日志（报告体来自浏览器，是不可信输入） */
const REPORT_FIELDS = ['document-uri', 'violated-directive', 'effective-directive', 'blocked-uri', 'source-file', 'line-number', 'disposition'] as const;
export const CSP_REPORT_MAX_BYTES = 16 * 1024;

/** 把一份 CSP 违例报告（application/csp-report 或 report-to 数组）裁剪成可安全记日志的摘要；无法解析返回 null */
export function summarizeCspReport(raw: string): Record<string, string>[] | null {
  let body: unknown;
  try {
    body = JSON.parse(raw);
  } catch {
    return null;
  }
  const items = Array.isArray(body) ? body.map((r) => (r as { body?: unknown })?.body) : [(body as { 'csp-report'?: unknown })?.['csp-report']];
  const out: Record<string, string>[] = [];
  for (const it of items.slice(0, 10)) {
    if (!it || typeof it !== 'object') continue;
    const rec = it as Record<string, unknown>;
    const s: Record<string, string> = {};
    for (const k of REPORT_FIELDS) {
      // report-to 格式用 camelCase（documentURL、effectiveDirective、blockedURL…）
      const camel = k.replace(/-(\w)/g, (_, c: string) => c.toUpperCase()).replace(/Uri$/, 'URL');
      const v = rec[k] ?? rec[camel];
      if (v !== undefined && v !== null) s[k] = String(v).slice(0, 300);
    }
    if (Object.keys(s).length) out.push(s);
  }
  return out.length ? out : null;
}
