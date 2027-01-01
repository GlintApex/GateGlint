import { createContext, useCallback, useContext, useEffect, useMemo, useState, type ReactElement, type ReactNode } from 'react';
import { App as AntdApp, ConfigProvider } from 'antd';
import { APP_ACCENTS, type Appearance } from './tokens';
import { glintCssText, glintCssVars } from './cssVars';
import { createGlintTheme } from './createGlintTheme';
import { readStorage, writeStorage } from '../storage';

export type ThemeMode = 'auto' | 'light' | 'dark';

interface ThemeSetting { mode: ThemeMode; setMode: (m: ThemeMode) => void }
const SettingCtx = createContext<ThemeSetting>({ mode: 'auto', setMode: () => {} });
const AppearanceCtx = createContext<Appearance>('light');

export const useThemeSetting = () => useContext(SettingCtx);
export const useAppearance = () => useContext(AppearanceCtx);

/**
 * 单一可信源：mode(+系统偏好) → appearance，直接驱动 antd 算法。
 * SSR/首帧固定浅色，挂载后再读存储与 matchMedia，避免水合分叉。
 * accent 为应用强调色（默认 Gate）。
 */
export function ThemeModeProvider({ children, storageKey = 'glint.themeMode', accent }: {
  children: ReactNode; storageKey?: string; accent?: string;
}): ReactElement {
  const accentColor = accent ?? APP_ACCENTS.gate;
  const [mode, setModeState] = useState<ThemeMode>('auto');
  const [systemDark, setSystemDark] = useState(false);

  useEffect(() => {
    const saved = readStorage(storageKey);
    if (saved === 'auto' || saved === 'light' || saved === 'dark') setModeState(saved);
    const mq = window.matchMedia('(prefers-color-scheme: dark)');
    setSystemDark(mq.matches);
    const onChange = (e: MediaQueryListEvent) => setSystemDark(e.matches);
    mq.addEventListener('change', onChange);
    return () => mq.removeEventListener('change', onChange);
  }, [storageKey]);

  const setMode = useCallback((m: ThemeMode) => {
    setModeState(m);
    writeStorage(storageKey, m);
  }, [storageKey]);

  const appearance: Appearance = mode === 'dark' ? 'dark' : mode === 'light' ? 'light' : systemDark ? 'dark' : 'light';

  // 让 antd 之外的自定义样式跟随手动切换：data-theme 写到根元素
  useEffect(() => { document.documentElement.dataset.theme = appearance; }, [appearance]);

  // --glint-* 通过 <style>:root{…}</style> 输出：SSR 首帧即有（默认亮色），挂载后随明暗/强调色整体替换，不会残留旧变量
  const cssText = useMemo(() => glintCssText(glintCssVars({ accent: accentColor, mode: appearance })), [accentColor, appearance]);

  const setting = useMemo(() => ({ mode, setMode }), [mode, setMode]);
  const themeConfig = useMemo(() => createGlintTheme({ accent: accentColor, mode: appearance }), [appearance, accentColor]);

  return (
    <SettingCtx.Provider value={setting}>
      <AppearanceCtx.Provider value={appearance}>
        <style data-glint-vars="" dangerouslySetInnerHTML={{ __html: cssText }} />
        <ConfigProvider theme={themeConfig}>
          <AntdApp>{children}</AntdApp>
        </ConfigProvider>
      </AppearanceCtx.Provider>
    </SettingCtx.Provider>
  );
}
