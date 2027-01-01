import { useCallback, useEffect, useState } from 'react';
import type { ResolvedHelp } from './context';
import type { ChangelogBundle, HelpBundle } from './types';

// 已加载的 bundle 按「手册树（basePath）+ 种类 + 语言」缓存：同一会话里切页、开抽屉、⌘K 搜索都只取一次
const cache = new Map<string, Promise<unknown>>();

const unwrap = <T,>(m: T | { default: T }): T => (m && typeof m === 'object' && 'default' in m ? (m as { default: T }).default : m as T);

function loadOne<T>(key: string, load: () => Promise<T | { default: T }>): Promise<T> {
  let p = cache.get(key) as Promise<T> | undefined;
  if (!p) {
    p = Promise.resolve().then(load).then(unwrap);
    cache.set(key, p);
    // 失败不缓存，重试时重新加载
    p.catch(() => { if (cache.get(key) === p) cache.delete(key); });
  }
  return p;
}

/** 按语言链依次尝试加载，第一个成功的为准；全部失败则 reject 最后一个错误 */
export async function loadBundle<K extends 'help' | 'changelog'>(
  h: ResolvedHelp, kind: K, langs: readonly string[] = h.langs,
): Promise<K extends 'help' ? HelpBundle : ChangelogBundle> {
  const loader = (kind === 'help' ? h.options.loadHelp : h.options.loadChangelog) as ((lang: string) => Promise<unknown>) | undefined;
  if (!loader) throw new Error('没有配置 loadChangelog');
  let last: unknown;
  for (const lang of langs) {
    try {
      return await loadOne(`${h.helpPath}|${kind}|${lang}`, () => loader(lang)) as K extends 'help' ? HelpBundle : ChangelogBundle;
    } catch (e) { last = e; }
  }
  throw last;
}

/** 测试用：清空缓存 */
export const clearHelpCache = (): void => { cache.clear(); };

export interface BundleState<T> { data: T | null; error: boolean; retry: () => void }

/** 组件里加载 bundle：传了 given（服务端预取、SEO 用）就直接用，否则挂载后懒加载 */
export function useBundle<K extends 'help' | 'changelog'>(
  h: ResolvedHelp, kind: K, given?: (K extends 'help' ? HelpBundle : ChangelogBundle) | null, langs?: readonly string[],
): BundleState<K extends 'help' ? HelpBundle : ChangelogBundle> {
  type T = K extends 'help' ? HelpBundle : ChangelogBundle;
  const [data, setData] = useState<T | null>(given ?? null);
  const [error, setError] = useState(false);
  const [nonce, setNonce] = useState(0);
  const chain = (langs ?? h.langs).join('|');
  useEffect(() => {
    if (given) { setData(given); return; }
    let alive = true;
    setError(false);
    loadBundle(h, kind, chain.split('|')).then((b) => { if (alive) setData(b as T); }, () => { if (alive) { setData(null); setError(true); } });
    return () => { alive = false; };
  // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [given, kind, chain, h.helpPath, nonce]);
  const retry = useCallback(() => setNonce((n) => n + 1), []);
  return { data, error, retry };
}
