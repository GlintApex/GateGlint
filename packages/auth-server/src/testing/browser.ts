interface StoredCookie { name: string; value: string; path: string }

/** cookie Path 匹配（RFC 6265 §5.1.4） */
function pathMatches(requestPath: string, cookiePath: string): boolean {
  if (requestPath === cookiePath) return true;
  if (!requestPath.startsWith(cookiePath)) return false;
  return cookiePath.endsWith('/') || requestPath[cookiePath.length] === '/';
}

/** 极简"浏览器"：按 origin 保存 cookie 并遵守 cookie 的 Path，手动跟随跳转。仅用于测试 */
export class Browser {
  // origin → (path + name) → cookie
  private jars = new Map<string, Map<string, StoredCookie>>();

  private jar(origin: string) {
    return this.jars.get(origin) ?? this.jars.set(origin, new Map()).get(origin)!;
  }

  /** 生成发往 origin 下 pathname 的 Cookie 头；pathname 默认为 /（只包含 Path=/ 的 cookie） */
  cookieHeader(origin: string, pathname = '/'): string {
    return [...this.jar(origin).values()].filter((c) => pathMatches(pathname, c.path)).map((c) => `${c.name}=${c.value}`).join('; ');
  }

  private store(origin: string, res: Response) {
    for (const sc of res.headers.getSetCookie()) {
      const [pair, ...attrs] = sc.split(';');
      const i = pair!.indexOf('=');
      const name = pair!.slice(0, i).trim();
      const value = pair!.slice(i + 1);
      // 未指定 Path 时简化为 /
      const pathAttr = attrs.map((a) => a.trim()).find((a) => /^path=/i.test(a));
      const path = pathAttr && pathAttr.slice(5).startsWith('/') ? pathAttr.slice(5) : '/';
      const key = `${path}\u0000${name}`;
      if (value === '' || /max-age=0\b/i.test(sc) || /expires=Thu, 01 Jan 1970/i.test(sc)) this.jar(origin).delete(key);
      else this.jar(origin).set(key, { name, value, path });
    }
  }

  async request(url: string, init: RequestInit = {}): Promise<Response> {
    const u = new URL(url);
    const res = await fetch(u, { ...init, redirect: 'manual', headers: { ...(init.headers as Record<string, string> | undefined), cookie: this.cookieHeader(u.origin, u.pathname) } });
    this.store(u.origin, res);
    return res;
  }

  get(url: string): Promise<Response> {
    return this.request(url);
  }

  post(url: string, body?: unknown, contentType: 'json' | 'form' = 'json'): Promise<Response> {
    const isForm = contentType === 'form';
    return this.request(url, {
      method: 'POST',
      headers: body === undefined ? {} : { 'content-type': isForm ? 'application/x-www-form-urlencoded' : 'application/json' },
      body: body === undefined ? undefined : isForm ? new URLSearchParams(body as Record<string, string>).toString() : JSON.stringify(body),
    });
  }

  /** 从 url 开始 GET 并跟随 3xx；遇到 stopAt 命中的地址时不请求、直接返回 */
  async follow(url: string, opts: { stopAt?: (u: URL) => boolean; max?: number } = {}): Promise<{ url: URL; res: Response }> {
    let current = new URL(url);
    for (let i = 0; i < (opts.max ?? 15); i++) {
      if (opts.stopAt?.(current)) return { url: current, res: new Response(null, { status: 299 }) };
      const res = await this.get(current.toString());
      const loc = res.headers.get('location');
      if (res.status < 300 || res.status >= 400 || !loc) return { url: current, res };
      current = new URL(loc, current);
    }
    throw new Error('too many redirects');
  }
}
