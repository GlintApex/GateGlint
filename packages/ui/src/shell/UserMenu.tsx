import { useState, type CSSProperties, type ReactElement } from 'react';
import { Button, Dropdown, Tooltip, type MenuProps } from 'antd';
import { ChevronsUpDown, Info, LogIn, LogOut, Monitor, Moon, Sun } from 'lucide-react';
import { useTranslations } from 'next-intl';
import { useAuth } from '@glintapex/auth-web';
import { Avatar } from '../primitives/Avatar';
import { useThemeSetting, type ThemeMode } from '../theme/ThemeModeProvider';
import { fontSize, radius, space } from '../theme/tokens';
import { displayVersion } from '../components/versionInfo';
import { useShellApp } from './ShellContext';
import { DEFAULT_LOCALES, currentMark, extraMenuItems, handleExtraKey, useAccountItem, useLocaleItems, useLogoutAction, useSwitchLocaleKey, type UserMenuItem } from './userMenuShared';
const THEMES: { mode: ThemeMode; icon: typeof Sun; label: 'themeLight' | 'themeDark' | 'themeAuto' }[] = [
  { mode: 'light', icon: Sun, label: 'themeLight' },
  { mode: 'dark', icon: Moon, label: 'themeDark' },
  { mode: 'auto', icon: Monitor, label: 'themeAuto' },
];

const ellipsis: CSSProperties = { overflow: 'hidden', textOverflow: 'ellipsis', whiteSpace: 'nowrap' };
/** 原生 button 去掉默认外观（保留浏览器焦点环） */
const triggerStyle: CSSProperties = {
  display: 'flex', alignItems: 'center', gap: space[1], width: '100%', minWidth: 0, margin: 0, padding: space[1],
  border: 0, background: 'transparent', color: 'inherit', font: 'inherit', textAlign: 'start', cursor: 'pointer', borderRadius: radius.control,
};

/**
 * 侧栏底部用户菜单（数据来自 useAuth）：账号设置、主题、语言、关于（AppShell 内，点击打开关于对话框；独立使用时为只读的版本行）、退出。
 * guest：访客模式（页面不要求登录），未登录或认证服务出错时显示"登录"链接；加载中不显示，避免闪动。
 */
export function UserMenu({ collapsed = false, accountHref, onNavigate, version, guest, locales = DEFAULT_LOCALES, hrefOf, extraItems }: {
  collapsed?: boolean; accountHref: string; onNavigate: (path: string) => void; version: string; guest?: { loginHref: string };
  /** 插在「账号设置」之后的自定义项（AppShell 的 userMenuItems 与帮助入口） */
  extraItems?: readonly UserMenuItem[];
  /** 语言列表（与 createGlintRouting 的 locales 一致），默认 ['zh', 'en'] */
  locales?: readonly string[];
  /** 账号设置链接的 href（如加 locale 前缀）；onNavigate 仍收到原始 accountHref */
  hrefOf?: (path: string) => string;
}): ReactElement {
  const t = useTranslations('glint.shell');
  const { me, status } = useAuth();
  const { mode, setMode } = useThemeSetting();
  const app = useShellApp();
  const [open, setOpen] = useState(false);
  // 与右上角入口共用：账号设置项、语言项、语言切换、退出
  const accountItem = useAccountItem(accountHref, hrefOf);
  const localeItems = useLocaleItems(locales);
  const switchLocaleKey = useSwitchLocaleKey(locales);
  const logout = useLogoutAction();
  if (!me) {
    if (!guest || status === 'loading' || status === 'authenticated') return <></>;
    // 整页跳转到登录路由（OIDC 重定向不能走客户端导航）
    const login = (
      <Button type={collapsed ? 'text' : 'primary'} block={!collapsed} href={guest.loginHref}
        icon={<LogIn size={16} aria-hidden />} aria-label={collapsed ? t('signIn') : undefined}>
        {collapsed ? null : t('signIn')}
      </Button>
    );
    return collapsed ? <Tooltip title={t('signIn')} placement="right">{login}</Tooltip> : login;
  }
  const { user } = me;

  const buildTime = app?.buildTime ? ` · ${app.buildTime.slice(0, 10)} ${app.buildTime.slice(11, 16)} UTC` : '';
  const items: MenuProps['items'] = [
    accountItem,
    ...extraMenuItems(extraItems, hrefOf),
    { type: 'divider' },
    {
      type: 'group', key: 'theme', label: t('theme'),
      children: THEMES.map(({ mode: m, icon: Icon, label }) => ({
        key: `theme:${m}`, icon: <Icon size={16} aria-hidden />, label: t(label), extra: mode === m ? currentMark : undefined,
      })),
    },
    {
      type: 'group', key: 'language', label: t('language'),
      children: localeItems,
    },
    { type: 'divider' },
    app?.openAbout
      ? {
        key: 'about', icon: <Info size={16} aria-hidden />, label: t('about'),
        extra: <span style={{ fontSize: fontSize.small, color: 'var(--glint-text-secondary)' }}>{displayVersion(app.aboutVersion ?? version)}</span>,
      }
      : { key: 'version', disabled: true, label: <span style={{ fontSize: fontSize.small }}>{t('version', { version })}{buildTime}</span> },
    { key: 'logout', icon: <LogOut size={16} aria-hidden />, label: t('logout') },
  ];

  const onClick: NonNullable<MenuProps['onClick']> = ({ key }) => {
    setOpen(false);
    if (key === 'account') onNavigate(accountHref);
    else if (handleExtraKey(key, extraItems, onNavigate)) return;
    else if (key === 'about') app?.openAbout?.();
    else if (key === 'logout') logout();
    else if (key.startsWith('theme:')) setMode(key.slice(6) as ThemeMode);
    else if (key.startsWith('locale:')) switchLocaleKey(key);
  };

  return (
    <Dropdown trigger={['click']} open={open} onOpenChange={setOpen} placement="topLeft" menu={{ items, onClick }}>
      <button type="button" aria-haspopup="menu" aria-expanded={open} aria-label={collapsed ? user.name : undefined} style={{ ...triggerStyle, padding: collapsed ? space[0] : space[1] }}>
        <Avatar src={user.picture} name={user.name} seed={user.glintId} size={32} decorative />
        {collapsed ? null : (
          <>
            <span style={{ display: 'flex', flexDirection: 'column', flex: 1, minWidth: 0, lineHeight: 1.3 }}>
              <span style={{ ...ellipsis, fontWeight: 500, color: 'var(--glint-text)' }}>{user.name}</span>
              <span style={{ ...ellipsis, fontSize: fontSize.small, color: 'var(--glint-text-secondary)' }}>{user.email}</span>
            </span>
            <ChevronsUpDown size={14} aria-hidden style={{ flex: 'none', color: 'var(--glint-text-tertiary)' }} />
          </>
        )}
      </button>
    </Dropdown>
  );
}
