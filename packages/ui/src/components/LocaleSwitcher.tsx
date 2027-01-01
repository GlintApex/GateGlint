import type { ReactNode } from 'react';
import { Segmented } from 'antd';
import { useLocale } from 'next-intl';

const DEFAULT_LOCALES = [{ value: 'zh', label: '中' }, { value: 'en', label: 'EN' }];

/** 整页硬导航到目标语言的同一页面（保留查询串与 #hash 页内锚点）；hash 可另给，用于地址栏里已去掉、但新页面还需要的内容 */
export function switchLocaleHard(target: string, locales: string[], hash = window.location.hash): void {
  const { pathname, search } = window.location;
  window.location.href = localizedPath(pathname, search, target, locales) + (hash ?? '');
}

/** 纯函数：把当前路径的 locale 段换成目标 locale（没有 locale 段则补上） */
export function localizedPath(pathname: string, search: string, target: string, locales: string[]): string {
  const re = new RegExp(`^/(${locales.map((l) => l.replace(/[.*+?^${}()|[\]\\]/g, '\\$&')).join('|')})(?=/|$)`);
  const rest = pathname.replace(re, '');
  return `/${target}${rest === '/' ? '' : rest}${search}`;
}

/**
 * 语言切换：用整页硬导航而非 next-intl 软导航。
 * 硬导航保证 next-intl 服务端文案、菜单与 antd locale 一次性全部切换，不留旧语言残留。
 */
export function LocaleSwitcher({ locales = DEFAULT_LOCALES }: { locales?: { value: string; label: string }[] }): ReactNode {
  const locale = useLocale();
  return (
    <Segmented
      size="small"
      value={locale}
      onChange={(v) => switchLocaleHard(String(v), locales.map((l) => l.value))}
      options={locales}
    />
  );
}
