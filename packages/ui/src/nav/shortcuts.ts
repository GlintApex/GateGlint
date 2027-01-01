import { useEffect, useRef } from 'react';
import { isEditable } from '../shell/ShellContext';
import { currentScope, resolveTrail, type RouteDef, type RouteTable } from './core';
import { setNavOverlay, type ShortcutItem } from './guard';
import { availableRoutes, type AvailableRoute } from './shellRoutes';
import { preloadPageNav } from '../page/navPreload';

// 键盘快捷键（零依赖）：路由表声明 shortcut（如 'g m'），按键序列 1 秒内有效；'?' 打开帮助。
// AppShell 在挂载后按需加载本文件并调用 bindShortcuts，不进首屏 JS。

/** 一个快捷键绑定：keys 为空格分隔的按键序列 */
export interface ShortcutBinding extends ShortcutItem { run: () => void }

/** 序列内相邻两键的最大间隔 */
export const SEQUENCE_TIMEOUT = 1000;

const norm = (keys: string): string => keys.trim().toLowerCase().split(/\s+/).join(' ');

/**
 * 有打开的对话框 / 抽屉（antd 关闭后以 display:none 隐藏或直接卸载）时快捷键不生效。
 * 依赖 antd 内部类名 .ant-modal-wrap / .ant-drawer-open：升级 antd 时由 shellNav.test 的用例回归。
 */
function overlayOpen(): boolean {
  for (const el of document.querySelectorAll<HTMLElement>('.ant-modal-wrap, .ant-drawer-open')) {
    if (el.style.display !== 'none') return true;
  }
  return false;
}

/**
 * 在 window 上监听按键：不在输入框 / 文本域 / 下拉 / contenteditable 中、没有打开的对话框、不带 ⌘ / Ctrl / Alt 时，
 * 按序列匹配 bindings（不区分大小写）；'?' 调用 onHelp。返回解绑函数。
 */
export function bindShortcuts(getBindings: () => readonly ShortcutBinding[], onHelp: () => void): () => void {
  let buf: string[] = [];
  let at = 0;
  const match = (seq: string[]): ShortcutBinding | 'prefix' | null => {
    const s = seq.join(' ');
    let prefix = false;
    for (const b of getBindings()) {
      const k = norm(b.keys);
      if (k === s) return b;
      if (k.startsWith(`${s} `)) prefix = true;
    }
    return prefix ? 'prefix' : null;
  };
  const onKey = (e: KeyboardEvent): void => {
    if (e.defaultPrevented || e.metaKey || e.ctrlKey || e.altKey || e.repeat || e.isComposing) return;
    const key = e.key ?? '';
    if (key.length !== 1 || key === ' ' || isEditable(e.target) || overlayOpen()) return;
    if (key === '?') { buf = []; e.preventDefault(); onHelp(); return; }
    const now = Date.now();
    if (now - at > SEQUENCE_TIMEOUT) buf = [];
    at = now;
    buf.push(key.toLowerCase());
    let hit = match(buf);
    // 序列中途按错：以当前键重新开始（如 'x g m'）
    if (hit === null && buf.length > 1) { buf = [key.toLowerCase()]; hit = match(buf); }
    if (hit === null) { buf = []; return; }
    if (hit === 'prefix') return;
    buf = [];
    e.preventDefault();
    hit.run();
  };
  window.addEventListener('keydown', onKey);
  return () => window.removeEventListener('keydown', onKey);
}

/** 打开快捷键帮助（需要 AppShell 作为浮层宿主） */
export const openShortcutHelp = (items: ShortcutItem[]): void => setNavOverlay({ kind: 'help', items });

/** 路由表中声明了 shortcut、与当前路由（未精确匹配时为最近的已知祖先）同作用域、参数可由 pathname 补全且有权限的路由 → 绑定 */
export function routeShortcuts(table: RouteTable, pathname: string, navigate: (path: string, route: RouteDef) => void, context?: unknown): ShortcutBinding[] {
  return availableRoutes(table, resolveTrail(table, pathname).params, context, currentScope(table, pathname))
    .filter((a) => a.route.shortcut)
    .map((a) => ({ keys: a.route.shortcut!, label: a.label, run: () => navigate(a.href, a.route) }));
}

/**
 * 不使用 AppShell 时的快捷键接入（AppShell 传 routes 时已内置，不要重复调用）：
 * 路由表 shortcut 按序列跳转；'?' 打开帮助（帮助面板需要 AppShell 作为宿主，否则只做跳转）。
 * pathname（不含 locale 前缀）用于补全 '/o/:org/…' 这类参数；补不全的路由不绑定。
 */
export function useShortcuts(table: RouteTable, navigate: (path: string, route: RouteDef) => void, opts: { pathname?: string; context?: unknown } = {}): void {
  const latest = useRef<ShortcutBinding[]>([]);
  latest.current = routeShortcuts(table, opts.pathname ?? '/', navigate, opts.context);
  useEffect(() => bindShortcuts(() => latest.current, () => openShortcutHelp(latest.current)), []);
}

type ShellKeysCtx = { current: { pages: readonly AvailableRoute[] | null; visible?: readonly string[] | null; loading?: boolean; nav: (path: string) => void } };

/** 外壳状态 → 快捷键列表（与 ⌘K 页面命令同一过滤规则） */
function shellShortcutList(ctx: ShellKeysCtx): ShortcutBinding[] {
  const { pages, visible, loading, nav } = ctx.current;
  return (loading ? [] : pages ?? [])
    .filter((a) => a.route.shortcut && (!visible || visible.includes(a.route.id)))
    .map((a) => ({ keys: a.route.shortcut!, label: a.label, run: () => nav(a.href) }));
}

/** AppShell 内部：打开快捷键帮助（帮助入口的「键盘快捷键」项） */
export const openShellShortcutHelp = (ctx: ShellKeysCtx): void => openShortcutHelp(shellShortcutList(ctx));

/** AppShell 内部：外壳状态（可达路由、visibleMenuKeys、菜单加载中、受守卫的导航）→ 快捷键；与 ⌘K 页面命令同一过滤规则 */
export function bindShellShortcuts(ctx: ShellKeysCtx): () => void {
  const list = (): ShortcutBinding[] => shellShortcutList(ctx);
  // 外壳挂载后的空闲工作放在这个懒加载块里（不占首屏）：预加载列表 / 详情页的网址能力
  const w = window as Window & { requestIdleCallback?: (cb: () => void) => number };
  if (w.requestIdleCallback) w.requestIdleCallback(preloadPageNav); else setTimeout(preloadPageNav, 1);
  return bindShortcuts(list, () => openShortcutHelp(list()));
}
