import { useState, type ReactElement } from 'react';
import { Button, Dropdown, type MenuProps } from 'antd';
import { Languages } from 'lucide-react';
import { useLocale, useTranslations } from 'next-intl';
import { DEFAULT_LOCALES, useLanguageLabel, useLocaleItems, useSwitchLocaleKey } from './userMenuShared';

/**
 * 顶栏右上角语言选择：Languages 图标 + 当前语言名，下拉列出 locales；
 * 菜单项与切换逻辑（localizedPath 整页硬导航）与左下角 UserMenu 的语言分组同源。
 */
export function TopbarLocaleSelect({ locales = DEFAULT_LOCALES, hash }: {
  /** 语言列表（与 createGlintRouting 的 locales 一致），默认 ['zh', 'en'] */
  locales?: readonly string[];
  /** 切换时带到新页面的 #hash；默认沿用地址栏里的 */
  hash?: string;
}): ReactElement {
  const t = useTranslations('glint.shell');
  const locale = useLocale();
  const label = useLanguageLabel();
  const items = useLocaleItems(locales);
  const switchLocaleKey = useSwitchLocaleKey(locales, hash);
  const [open, setOpen] = useState(false);
  const current = label(locale);
  const onClick: NonNullable<MenuProps['onClick']> = ({ key }) => { setOpen(false); switchLocaleKey(key); };
  return (
    <Dropdown trigger={['click']} open={open} onOpenChange={setOpen} placement="bottomRight" menu={{ items, onClick }}>
      <Button type="text" aria-haspopup="menu" aria-expanded={open} aria-label={t('languageCurrent', { name: current })} icon={<Languages size={16} aria-hidden />}>
        {current}
      </Button>
    </Dropdown>
  );
}
