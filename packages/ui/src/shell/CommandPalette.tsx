import { lazy, Suspense, useEffect, useRef, useState, type ReactElement } from 'react';
import { useCommandPalette, type ResourceSearch } from './commands';
import { isRichEditable } from './ShellContext';

// 对话框（antd Modal / Input 与结果列表）按需加载：快捷键与焦点还原留在这里（首屏即生效），
// 对话框代码在首次打开时才下载；按下 ⌘ / Ctrl 或指向顶栏搜索按钮时提前预取，首次打开基本无等待
const loadDialog = (): Promise<typeof import('./CommandPaletteDialog')> => import('./CommandPaletteDialog');
const Dialog = lazy(() => loadDialog().then((m) => ({ default: m.CommandPaletteDialog })));

/** 预取命令面板对话框代码（幂等，失败忽略：真正打开时会重新加载） */
export function preloadCommandPalette(): void {
  loadDialog().catch(() => {});
}

/**
 * ⌘K / Ctrl+K 命令面板：子串过滤（不区分大小写，label + keywords），
 * ↑↓ 移动（首尾循环）、Enter 执行、Esc 关闭，关闭后焦点回到打开前的元素。
 * 输入框内可用（再按一次关闭）；contenteditable 内不响应，避免抢占富文本的 Ctrl+K（插入链接）。
 * 传 search 时同时搜索资源，结果分组显示。
 */
export function CommandPalette({ search, onNavigate }: {
  /** 资源搜索（成员、组织、应用…）：结果按分组显示在本地命令之后；防抖 200ms，过期请求被中止 */
  search?: ResourceSearch;
  /** 资源搜索结果的导航（AppShell 内已接好） */
  onNavigate?: (href: string) => void;
} = {}): ReactElement {
  const { open, setOpen, restoreFocus } = useCommandPalette();

  useEffect(() => {
    const onKey = (e: globalThis.KeyboardEvent): void => {
      if (e.key === 'Meta' || e.key === 'Control') { preloadCommandPalette(); return; }
      if (!(e.metaKey || e.ctrlKey) || e.altKey || e.shiftKey || (e.key ?? '').toLowerCase() !== 'k') return;
      if (isRichEditable(e.target)) return;
      e.preventDefault();
      if (e.repeat) return;
      setOpen(!open);
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [open, setOpen]);

  // 每次关闭：还原焦点（命令已移走焦点时由 restoreFocus 内部跳过）
  const closedOnce = useRef(false);
  useEffect(() => {
    if (open) { closedOnce.current = true; return; }
    if (!closedOnce.current) return;
    closedOnce.current = false;
    restoreFocus();
  }, [open, restoreFocus]);

  // 首次打开后保持挂载（关闭动画、destroyOnHidden 由 Modal 自己处理）
  const [mounted, setMounted] = useState(false);
  if (open && !mounted) setMounted(true);
  return mounted ? <Suspense fallback={null}><Dialog search={search} onNavigate={onNavigate} /></Suspense> : <></>;
}
