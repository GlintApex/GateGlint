import type { ReactElement } from 'react';
import { Segmented } from 'antd';
import { useTranslations } from 'next-intl';
import { useThemeSetting, type ThemeMode } from '../theme/ThemeModeProvider';

/** 亮 / 暗 / 跟随系统 三态切换（读写 ThemeModeProvider） */
export function ThemeToggle(): ReactElement {
  const t = useTranslations('glint');
  const { mode, setMode } = useThemeSetting();
  return (
    <Segmented<ThemeMode>
      size="small" value={mode} onChange={setMode} aria-label={t('primitives.theme.label')}
      options={[
        { value: 'light', label: t('shell.themeLight') },
        { value: 'dark', label: t('shell.themeDark') },
        { value: 'auto', label: t('shell.themeAuto') },
      ]}
    />
  );
}
