import { useEffect, useMemo, useState } from 'react';

// "返回列表"：离开列表时把列表的网址（路径 + 查询串）与滚动位置记到 sessionStorage（按标签页隔离），
// 详情页的"返回"链接据此回到离开时的状态；没有记录（直接打开详情）时回到 fallback（列表默认状态）。

const PREFIX = 'glint.returnTo.';

interface Saved { path: string; search: string; scrollY?: number; at?: number }

/** 滚动记录的有效期：超过即不再恢复（避免很久之后回到同一网址时跳到过时的位置） */
const SCROLL_TTL = 30 * 60 * 1000;

function read(key: string): Saved | null {
  try {
    const v = JSON.parse(window.sessionStorage.getItem(PREFIX + key) ?? 'null') as Saved | null;
    return v && typeof v.path === 'string' && typeof v.search === 'string' ? v : null;
  } catch { return null; }
}

function write(key: string, v: Saved): void {
  try { window.sessionStorage.setItem(PREFIX + key, JSON.stringify(v)); } catch { /* 存储不可用：只是不记住 */ }
}

/** 记住当前网址（路径 + 查询串）与滚动位置 */
export function rememberReturn(key: string): void {
  write(key, { path: window.location.pathname, search: window.location.search, scrollY: Math.round(window.scrollY), at: Date.now() });
}

/**
 * 返回链接：有记录且记录的路径就是 fallback 的路径（允许带 locale 等前缀，如 /zh/o/acme/members）时，
 * 返回 fallback 的路径 + 记录的查询串；否则原样返回 fallback。
 */
export function returnHref(key: string, fallback: string): string {
  const s = read(key);
  if (!s || !s.search) return fallback;
  const base = fallback.split(/[?#]/)[0]!;
  return s.path === base || s.path.endsWith(base) ? base + s.search : fallback;
}

/**
 * 回到被记住的列表网址时恢复滚动位置；返回是否恢复。
 * 一次性：回到同一列表（无论查询串是否相同）都会清除滚动记录；超过 30 分钟的记录不恢复。
 */
export function restoreReturnScroll(key: string): boolean {
  const s = read(key);
  if (!s || s.scrollY === undefined || s.path !== window.location.pathname) return false;
  write(key, { path: s.path, search: s.search });
  if (s.search !== window.location.search || !(Date.now() - (s.at ?? 0) < SCROLL_TTL)) return false;
  window.scrollTo(0, s.scrollY);
  return true;
}

export interface ReturnTo {
  /** 离开列表前调用（如点击行）：记住列表网址与滚动位置 */
  remember(): void;
  /** 返回列表的链接；SSR 与水合首帧总是 fallback（避免水合分叉），挂载后才读取记录 */
  href(fallback: string): string;
  /** 列表数据加载完成后调用：若当前正是记住的列表网址，恢复滚动位置（ListPage 传 rowHref 时已内置） */
  restoreScroll(): boolean;
}

/** 返回列表：key 区分不同列表（如路由 id 'members'），列表页与详情页使用同一个 key */
export function useReturnTo(key: string): ReturnTo {
  const [mounted, setMounted] = useState(false);
  useEffect(() => { setMounted(true); }, []);
  return useMemo(() => ({
    remember: () => rememberReturn(key),
    href: (fallback: string) => (mounted ? returnHref(key, fallback) : fallback),
    restoreScroll: () => restoreReturnScroll(key),
  }), [key, mounted]);
}
