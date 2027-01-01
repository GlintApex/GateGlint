import { useSyncExternalStore } from 'react';

// 网址查询串的极小 store（零依赖、与框架无关）：读 window.location.search，写 history.pushState / replaceState。
// 写入后派发自定义事件，并监听 popstate（前进后退）；服务端快照为空串（各参数取默认值）。
// Next App Router（≥ 14.1）会同步原生 pushState / replaceState 到 useSearchParams / usePathname，两者可以混用。

const EVT = 'glint:urlchange';

function subscribe(cb: () => void): () => void {
  window.addEventListener('popstate', cb);
  window.addEventListener(EVT, cb);
  return () => { window.removeEventListener('popstate', cb); window.removeEventListener(EVT, cb); };
}

/** 统一成 location.search 的形式：带 '?'，无参数时为空串 */
const norm = (s: string): string => (!s || s === '?' ? '' : s[0] === '?' ? s : `?${s}`);

/**
 * 当前查询串（含 '?'，无参数时为空串）。
 * SSR 与水合首帧用 serverSearch（服务端拿不到 window.location；Next 页面从 searchParams 传入，首帧即为网址中的状态），默认空串。
 */
export function useLocationSearch(serverSearch = ''): string {
  return useSyncExternalStore(subscribe, () => window.location.search, () => norm(serverSearch));
}

/**
 * 修改查询参数（只动 edit 改到的参数，路径与 hash 保持不变）；结果与当前网址相同时什么都不做。
 * state 传 null：Next 会把自己的内部状态并入（传入带 __NA 的旧 state 反而会让 Next 跳过同步）。
 */
export function editSearchParams(edit: (sp: URLSearchParams) => void, replace?: boolean): void {
  const url = new URL(window.location.href);
  edit(url.searchParams);
  if (url.href === window.location.href) return;
  window.history[replace ? 'replaceState' : 'pushState'](null, '', url.pathname + url.search + url.hash);
  window.dispatchEvent(new Event(EVT));
}
