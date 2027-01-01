import { createContext, useContext, type ReactNode } from 'react';
import type { HelpOptions } from '../help/types';

/**
 * AppShell 向侧栏部件（OrgSwitcher 无组织时的占位、UserMenu 的构建时间与「关于」入口）下发的应用信息；外壳之外为 null。
 * 只放稳定的原始值 / 回调（完整的 about 由外壳直接交给对话框），避免 App 每次传入新对象导致消费方重渲染。
 */
export interface ShellAppInfo {
  name: string; logo: ReactNode; buildTime?: string;
  /** 有版本信息时的版本号；UserMenu 的「关于」项旁显示 */
  aboutVersion?: string;
  /** 有版本信息时存在：打开「关于」对话框 */
  openAbout?: () => void;
  /** 外壳导航（经未保存守卫）；页面组件（ListPage 行跳转、DetailPage 前后切换）在外壳内用它 */
  navigate?: (path: string) => void;
  /** 应用内路径 → 链接 href（如加 locale 前缀） */
  hrefOf?: (path: string) => string;
  /** AppShell 的 help 属性：外壳内的帮助组件（HelpCenter、HelpLink…）不需要再包 HelpProvider */
  help?: HelpOptions;
}

export const ShellAppContext = createContext<ShellAppInfo | null>(null);

export const useShellApp = (): ShellAppInfo | null => useContext(ShellAppContext);

/** 外壳导航（经未保存守卫）；外壳之外为 null。供 App 把它转交给不直接依赖本包的页面（如控制台扩展） */
export const useShellNavigate = (): ((path: string) => void) | null => useContext(ShellAppContext)?.navigate ?? null;

/**
 * 外壳内链接（菜单项、账号设置）的点击处理：
 * - 修饰键 / 非主键点击：阻止冒泡到 antd Menu 的 onClick，交给浏览器（新标签页打开等）；
 * - 普通点击：阻止浏览器整页跳转，冒泡给 Menu 的 onClick 走客户端导航（键盘回车同样经 Menu onClick）。
 */
export function shellLinkClick(e: ClickLike & { preventDefault(): void; stopPropagation(): void }): void {
  if (!isPlainClick(e)) { e.stopPropagation(); return; }
  e.preventDefault();
}

interface ClickLike { button: number; metaKey: boolean; ctrlKey: boolean; shiftKey: boolean; altKey: boolean }

/** 主键、无修饰键的普通点击（其余交给浏览器默认行为） */
export function isPlainClick(e: ClickLike): boolean {
  return e.button === 0 && !e.metaKey && !e.ctrlKey && !e.shiftKey && !e.altKey;
}

/** 快捷键不在可编辑区域内生效（如富文本里 Ctrl+B 是加粗） */
export function isEditable(target: EventTarget | null): boolean {
  if (!(target instanceof HTMLElement)) return false;
  if (target.isContentEditable || ['INPUT', 'TEXTAREA', 'SELECT'].includes(target.tagName)) return true;
  // 兜底：部分环境（如 jsdom）未实现 isContentEditable，按最近的 contenteditable 祖先判断
  return target.closest('[contenteditable]:not([contenteditable="false"])') !== null;
}

/**
 * ⌘K / Ctrl+K 的排除区：只排除 contenteditable（富文本编辑器里 Ctrl+K 是插入链接）；
 * INPUT / TEXTAREA / SELECT 内允许打开面板（与 isEditable 不同，后者用于 ⌘B）。
 */
export function isRichEditable(target: EventTarget | null): boolean {
  if (!(target instanceof HTMLElement)) return false;
  if (target.isContentEditable) return true;
  const host = target.closest('[contenteditable]');
  return host !== null && host.getAttribute('contenteditable') !== 'false';
}
