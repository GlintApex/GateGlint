import { useEffect } from 'react';
import { useTranslations } from 'next-intl';
import { isPlainClick } from '../shell/ShellContext';
import { needsLeaveConfirm, withoutLeaveGuard } from './guard';
import { addLeaveGuard, confirmLeave, leaveJustConfirmed } from './leave';

/** 点击的是否为会离开当前页面的站内链接（同源、非新窗口 / 下载、路径或查询串不同） */
function leavingAnchor(e: MouseEvent): HTMLAnchorElement | null {
  if (e.defaultPrevented || !isPlainClick(e)) return null;
  const a = e.target instanceof Element ? e.target.closest('a[href]') : null;
  if (!(a instanceof HTMLAnchorElement) || (a.target && a.target !== '_self') || a.hasAttribute('download')) return null;
  const url = new URL(a.href, window.location.href);
  if (url.origin !== window.location.origin) return null; // 站外链接由 beforeunload 处理
  return url.pathname === window.location.pathname && url.search === window.location.search ? null : a;
}

/**
 * 未保存提示：dirty 为 true 时，
 * - 刷新 / 关闭标签页 / 跳到站外：浏览器原生 beforeunload 提示；
 * - AppShell 内的导航（菜单、面包屑、⌘K、快捷键、行跳转）：先弹确认框，确认后才导航；
 * - 页面内的站内链接（含 next/link）：捕获阶段拦下点击，确认后重新触发。
 * 浏览器后退 / 前进不拦截：popstate 发生时网址已经改变、无法取消，插入哑历史记录的做法会破坏历史栈。
 * 页面里自己调用 router.push 的程序化导航不在此列，需要时在调用前自行判断。
 */
export function useUnsavedChangesGuard(dirty: boolean): void {
  const message = useTranslations('glint.nav')('leaveDesc');
  useEffect(() => {
    if (!dirty) return;
    const off = addLeaveGuard(message);
    const onBeforeUnload = (e: BeforeUnloadEvent): void => {
      if (leaveJustConfirmed()) return;
      e.preventDefault();
      e.returnValue = '';
    };
    const onClick = (e: MouseEvent): void => {
      if (!needsLeaveConfirm()) return;
      const a = leavingAnchor(e);
      if (!a) return;
      e.preventDefault();
      e.stopImmediatePropagation();
      void confirmLeave().then((ok) => { if (ok) withoutLeaveGuard(() => a.click()); });
    };
    window.addEventListener('beforeunload', onBeforeUnload);
    document.addEventListener('click', onClick, true);
    return () => {
      off();
      window.removeEventListener('beforeunload', onBeforeUnload);
      document.removeEventListener('click', onClick, true);
    };
  }, [dirty, message]);
}
