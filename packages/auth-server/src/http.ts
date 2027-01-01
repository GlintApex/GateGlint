export function parseCookies(header: string | undefined): Record<string, string> {
  const out: Record<string, string> = {};
  if (!header) return out;
  for (const part of header.split(';')) {
    const i = part.indexOf('=');
    if (i < 0) continue;
    const name = part.slice(0, i).trim();
    const raw = part.slice(i + 1).trim();
    if (!name) continue;
    try { out[name] = decodeURIComponent(raw); } catch { out[name] = raw; }
  }
  return out;
}

export function serializeCookie(name: string, value: string, opts: { maxAgeSec: number; path?: string; secure: boolean }): string {
  const path = opts.path ?? '/';
  if (!/^[!#$%&'*+\-.^_`|~0-9A-Za-z]+$/.test(name)) throw new Error('invalid cookie name');
  if (!/^[\x21\x23-\x2B\x2D-\x3A\x3C-\x5B\x5D-\x7E]*$/.test(value)) throw new Error('invalid cookie value');
  if (/[;\u0000-\u001f\u007f]/.test(path)) throw new Error('invalid cookie path');
  return `${name}=${value}; Path=${path}; Max-Age=${opts.maxAgeSec}; HttpOnly; SameSite=Lax${opts.secure ? '; Secure' : ''}`;
}

export function clearCookie(name: string, opts: { path?: string; secure: boolean }): string {
  return serializeCookie(name, '', { maxAgeSec: 0, path: opts.path, secure: opts.secure });
}

/** 防开放重定向：只接受站内相对路径 */
export function safeReturnTo(v: unknown): string {
  if (typeof v !== 'string' || !v.startsWith('/') || v.startsWith('//') || v.startsWith('/\\')) return '/';
  if (/[\u0000-\u001f\u007f]/.test(v)) return '/';
  return v;
}

const esc = (s: string) => s.replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;').replace(/"/g, '&quot;');

/** 最小错误页：认证失败时给用户一个可重试的出口，避免重定向死循环 */
export function htmlPage(title: string, message: string, retryHref?: string): string {
  return `<!doctype html><html><head><meta charset="utf-8"><title>${esc(title)}</title></head>` +
    `<body style="font-family:system-ui;max-width:32rem;margin:4rem auto"><h1>${esc(title)}</h1><p>${esc(message)}</p>` +
    (retryHref ? `<p><a href="${esc(safeReturnTo(retryHref))}">Try again</a></p>` : '') + `</body></html>`;
}

/** 规范化查询参数：重复参数（数组）只取第一个字符串，丢弃非字符串值 */
export function normalizeQuery(q: unknown): Record<string, string | undefined> {
  const out: Record<string, string | undefined> = {};
  if (!q || typeof q !== 'object') return out;
  for (const [k, v] of Object.entries(q as Record<string, unknown>)) {
    const first = Array.isArray(v) ? v.find((x) => typeof x === 'string') : v;
    if (typeof first === 'string') out[k] = first;
  }
  return out;
}
