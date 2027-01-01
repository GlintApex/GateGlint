import { useEffect, useState, type ReactElement, type ReactNode } from 'react';
import { Breadcrumb, Button, Layout, Tooltip } from 'antd';
import { Menu as MenuIcon, PanelLeftClose, PanelLeftOpen, Search } from 'lucide-react';
import { useTranslations } from 'next-intl';
import { ThemeToggle } from '../primitives/ThemeToggle';
import { shellSize, space, stickyLayer } from '../theme/tokens';
import { useCommandPalette } from './commands';
import { preloadCommandPalette } from './CommandPalette';
import { isPlainClick } from './ShellContext';
import { TopbarLocaleSelect } from './TopbarLocaleSelect';
import { TopbarUserMenu } from './TopbarUserMenu';
import type { UserMenuItem } from './userMenuShared';

export interface TopbarProps {
  narrow: boolean;
  collapsed: boolean;
  /** 窄屏抽屉是否打开（菜单按钮的 aria-expanded） */
  drawerOpen: boolean;
  /** 桌面侧栏导航的 DOM id，供收起按钮 aria-controls（窄屏菜单按钮不引用：抽屉关闭时其内容不在 DOM 中） */
  controlsId: string;
  onToggleCollapsed: () => void;
  onOpenDrawer: () => void;
  breadcrumbs: { label: string; path?: string }[];
  /** 传入时代替 breadcrumbs 渲染（AppShell 由路由表生成的 Breadcrumbs） */
  breadcrumbNode?: ReactNode;
  onNavigate: (path: string) => void;
  /** path → 链接 href（如加 locale 前缀）；默认原样 */
  hrefOf?: (path: string) => string;
  extra?: ReactNode;
  /** 右上角头像下拉的账号设置路径（与左下角 UserMenu 同一 app.accountHref） */
  accountHref: string;
  /** 右上角语言选择的语言列表（与左下角 UserMenu 同源），默认 ['zh', 'en'] */
  locales?: readonly string[];
  /** 头像下拉的自定义项（与左下角 UserMenu 同源） */
  userMenuItems?: readonly UserMenuItem[];
}

/** 是否 Apple 平台（⌘ 还是 Ctrl）；SSR / 首帧按 Mac 处理，挂载后再检测，避免水合分叉 */
function useIsMac(): boolean {
  const [mac, setMac] = useState(true);
  useEffect(() => {
    const nav = navigator as Navigator & { userAgentData?: { platform?: string } };
    const platform = nav.userAgentData?.platform || nav.platform || '';
    setMac(/mac|iphone|ipad|ipod/i.test(platform));
  }, []);
  return mac;
}

/** 顶栏：收起按钮（窄屏为菜单按钮）、面包屑、搜索、应用附加内容（topbarExtra、通知）、语言选择、主题切换、头像简单下拉 */
export function Topbar(p: TopbarProps): ReactElement {
  const t = useTranslations('glint.shell');
  const toggleLabel = p.collapsed ? t('expandSidebar') : t('collapseSidebar');
  const tp = useTranslations('glint.palette');
  const palette = useCommandPalette();
  const mac = useIsMac();
  const last = p.breadcrumbs.length - 1;

  return (
    <Layout.Header style={{
      position: 'sticky', top: 0, zIndex: stickyLayer.topbar, height: shellSize.topbarHeight, lineHeight: 'normal',
      display: 'flex', alignItems: 'center', gap: space[1], paddingInline: space[3], minWidth: 0,
      background: 'var(--glint-bg)', borderBlockEnd: '1px solid var(--glint-border)',
    }}>
      {p.narrow
        ? <Button type="text" aria-label={t('openMenu')} aria-haspopup="dialog" aria-expanded={p.drawerOpen} icon={<MenuIcon size={18} aria-hidden />} onClick={p.onOpenDrawer} />
        : (
          <Tooltip title={`${toggleLabel} (⌘B)`}>
            <Button
              type="text" aria-label={toggleLabel} aria-expanded={!p.collapsed} aria-controls={p.controlsId}
              icon={p.collapsed ? <PanelLeftOpen size={18} aria-hidden /> : <PanelLeftClose size={18} aria-hidden />}
              onClick={p.onToggleCollapsed}
            />
          </Tooltip>
        )}
      {p.breadcrumbNode !== undefined
        ? <div style={{ flex: 1, minWidth: 0, overflow: 'hidden' }}>{p.breadcrumbNode}</div>
        : (
        <Breadcrumb
          aria-label={t('breadcrumb')}
          style={{ flex: 1, minWidth: 0, overflow: 'hidden', whiteSpace: 'nowrap' }}
          items={p.breadcrumbs.map((b, i) => ({
            key: `${i}-${b.label}`,
            title: b.path !== undefined && i !== last
              ? <a href={p.hrefOf ? p.hrefOf(b.path) : b.path} onClick={(e) => { if (!isPlainClick(e)) return; e.preventDefault(); p.onNavigate(b.path!); }}>{b.label}</a>
              : b.label,
          }))}
        />
        )}
      <div style={{ display: 'flex', alignItems: 'center', gap: space[1], flex: 'none' }}>
        {/* 搜索入口：打开命令面板（⌘K）；窄屏只留图标 */}
        <Tooltip title={`${tp('open')} (${mac ? '⌘K' : 'Ctrl K'})`}>
          <Button
            type="text" aria-label={tp('open')} aria-haspopup="dialog" aria-keyshortcuts={mac ? 'Meta+K' : 'Control+K'}
            icon={<Search size={18} aria-hidden />} onClick={() => palette.setOpen(true)}
            onPointerEnter={preloadCommandPalette} onFocus={preloadCommandPalette}
          />
        </Tooltip>
        {p.extra}
        {/* 窄屏下语言与主题切换在左下角用户菜单里，顶栏不放，避免溢出；头像保留 */}
        {p.narrow ? null : <TopbarLocaleSelect locales={p.locales} />}
        {p.narrow ? null : <ThemeToggle />}
        <TopbarUserMenu accountHref={p.accountHref} onNavigate={p.onNavigate} hrefOf={p.hrefOf} extraItems={p.userMenuItems} />
      </div>
    </Layout.Header>
  );
}
