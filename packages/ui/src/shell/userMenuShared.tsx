import { useCallback, type ReactElement } from 'react';
import { App, type MenuProps } from 'antd';
import { Check, Languages, UserRound, type LucideIcon } from 'lucide-react';
import { useLocale, useTranslations } from 'next-intl';
import { useAuth } from '@glintapex/auth-web';
import { switchLocaleHard } from '../components/LocaleSwitcher';
import { shellLinkClick } from './ShellContext';

// 左下角 UserMenu 与右上角入口（TopbarUserMenu / TopbarLocaleSelect）共用的逻辑，保证两处行为同源

/** 默认语言列表（与 GLINT_LOCALES 一致）；App 自定义语言时经 AppShell 的 locales 传入 */
export const DEFAULT_LOCALES: readonly string[] = ['zh', 'en'];

/** 菜单项右侧的"当前"标记 */
export const currentMark: ReactElement = <Check size={14} aria-hidden />;

/** 语言显示名：zh / en 用 glint 文案；其它语言用该语言自身书写的名称（如 日本語、Deutsch），不随界面语言变化 */
export function useLanguageLabel(): (l: string) => string {
  const t = useTranslations('glint.shell');
  return (l: string): string => {
    if (l === 'zh') return t('languageZh');
    if (l === 'en') return t('languageEn');
    try {
      const name = new Intl.DisplayNames([l], { type: 'language' }).of(l) ?? l;
      return name.charAt(0).toLocaleUpperCase(l) + name.slice(1);
    } catch { return l; }
  };
}

/** 语言菜单项（key 为 `locale:<l>`），当前语言带对勾 */
export function useLocaleItems(locales: readonly string[]): NonNullable<MenuProps['items']> {
  const locale = useLocale();
  const label = useLanguageLabel();
  return locales.map((l) => ({
    key: `locale:${l}`, icon: <Languages size={16} aria-hidden />, label: label(l),
    extra: locale === l ? currentMark : undefined,
  }));
}

/** 处理 `locale:<l>` 菜单键：切到其它语言时整页硬导航（localizedPath）；hash 见 switchLocaleHard */
export function useSwitchLocaleKey(locales: readonly string[], hash?: string): (key: string) => void {
  const locale = useLocale();
  return (key: string): void => {
    const target = key.slice(7);
    if (key.startsWith('locale:') && target !== locale) switchLocaleHard(target, [...locales], hash);
  };
}

/** 「账号设置」菜单项：真实链接（可新标签页打开），普通点击交给菜单 onClick 走 onNavigate(accountHref) */
export function useAccountItem(accountHref: string, hrefOf?: (path: string) => string): NonNullable<MenuProps['items']>[number] {
  const t = useTranslations('glint.shell');
  return {
    key: 'account', icon: <UserRound size={16} aria-hidden />,
    label: <a href={hrefOf ? hrefOf(accountHref) : accountHref} onClick={shellLinkClick}>{t('accountSettings')}</a>,
  };
}

/** 退出登录：useAuth().logout，失败时提示 logoutFailed */
export function useLogoutAction(): () => void {
  const t = useTranslations('glint.shell');
  const { logout } = useAuth();
  const { message } = App.useApp();
  return useCallback(() => { logout().catch(() => message.error(t('logoutFailed'))); }, [logout, message, t]);
}

/**
 * 用户菜单的应用自定义项（AppShell 的 userMenuItems；帮助入口也用它加「帮助」「版本更新说明」），插在「账号设置」之后。
 * path 是应用内路径：渲染为真实链接（可新标签页打开），普通点击走 onNavigate(path)。
 * dot：右侧小红点（如有未读）；有红点时用 ariaLabel 给读屏补上状态（如「版本更新说明（有新版本）」）。
 */
export interface UserMenuItem { key: string; label: string; icon: LucideIcon; path: string; dot?: boolean; ariaLabel?: string }

const dotStyle = { display: 'inline-block', width: 8, height: 8, borderRadius: '50%', background: 'var(--glint-error)' } as const;

/** 自定义项 → antd 菜单项（key 为 `extra:<key>`） */
export function extraMenuItems(items: readonly UserMenuItem[] | undefined, hrefOf?: (path: string) => string): NonNullable<MenuProps['items']> {
  return (items ?? []).map(({ key, label, icon: Icon, path, dot, ariaLabel }) => ({
    key: `extra:${key}`, icon: <Icon size={16} aria-hidden />,
    label: <a href={hrefOf ? hrefOf(path) : path} onClick={shellLinkClick} aria-label={dot && ariaLabel ? ariaLabel : undefined}>{label}</a>,
    extra: dot ? <span aria-hidden style={dotStyle} /> : undefined,
  }));
}

/** 处理 `extra:<key>` 菜单键：返回是否已处理 */
export function handleExtraKey(key: string, items: readonly UserMenuItem[] | undefined, onNavigate: (path: string) => void): boolean {
  if (!key.startsWith('extra:')) return false;
  const hit = items?.find((i) => i.key === key.slice(6));
  if (hit) onNavigate(hit.path);
  return true;
}
