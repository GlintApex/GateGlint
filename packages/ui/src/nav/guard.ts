import { useEffect, useSyncExternalStore } from 'react';

// 外壳导航浮层（快捷键帮助 / 离开确认）与未保存守卫的模块级极小 store。
// AppShell 静态引用本文件（首屏）：只放浮层 store 与守卫计数；确认流程在 leave.ts（有守卫时才加载），浮层组件按需加载。

/** 快捷键帮助中的一项：keys 为空格分隔的按键序列（如 'g m'） */
export interface ShortcutItem { keys: string; label: string }

export type NavOverlayState =
  | { kind: 'help'; items: ShortcutItem[] }
  | { kind: 'leave'; resolve: (ok: boolean) => void };

let overlay: NavOverlayState | null = null;
const subs = new Set<() => void>();
/** 守卫状态：n 为有未保存更改的守卫数；bypass 为确认后同步导航期间；hosts 为外壳宿主数；msg / at 见 leave.ts */
export const guardState = { n: 0, bypass: false, hosts: 0, msg: '', at: 0 };

/** 当前浮层（leave.ts 用） */
export const currentNavOverlay = (): NavOverlayState | null => overlay;

export function setNavOverlay(o: NavOverlayState | null): void {
  overlay = o;
  for (const f of subs) f();
}

const subscribe = (cb: () => void): (() => void) => { subs.add(cb); return () => { subs.delete(cb); }; };

/** AppShell 内部：登记为浮层宿主并订阅当前浮层 */
export function useNavOverlayHost(): NavOverlayState | null {
  useEffect(() => {
    guardState.hosts++;
    return () => {
      // 最后一个宿主卸载：未完成的离开确认按"取消"处理，浮层清空
      if (--guardState.hosts === 0 && overlay) { if (overlay.kind === 'leave') overlay.resolve(false); setNavOverlay(null); }
    };
  }, []);
  return useSyncExternalStore(subscribe, () => overlay, () => null);
}

/** 当前离开是否需要确认 */
export const needsLeaveConfirm = (): boolean => guardState.n > 0 && !guardState.bypass;

/** 外壳的导航包装：没有未保存更改时直接导航；否则加载确认流程，确认后再导航 */
export function guardedNavigate(navigate: (path: string) => void, path: string): void {
  if (!needsLeaveConfirm()) { navigate(path); return; }
  // 确认流程加载失败（如部署后旧页面的 chunk 已不存在）时退回原生确认，不吞掉导航
  void import('./leave').then((m) => m.confirmLeave(), () => window.confirm(guardState.msg))
    .then((ok) => { if (ok) withoutLeaveGuard(() => navigate(path)); });
}

/** 在确认已通过的情况下同步执行导航（期间不再触发守卫） */
export function withoutLeaveGuard(fn: () => void): void {
  guardState.bypass = true;
  try { fn(); } finally { guardState.bypass = false; }
}
