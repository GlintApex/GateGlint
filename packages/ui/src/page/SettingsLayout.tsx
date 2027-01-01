import type { ReactElement, ReactNode } from 'react';
import { Select, theme } from 'antd';
import type { LucideIcon } from 'lucide-react';
import { useTranslations } from 'next-intl';
import { fontSize, pageSize, space } from '../theme/tokens';
import { isPlainClick } from '../shell/ShellContext';
import { useNarrow } from '../shell/useNarrow';

export interface SettingsLayoutProps {
  title: ReactNode;
  nav: { key: string; label: string; icon: LucideIcon; path: string }[];
  activeKey: string;
  onNavigate: (p: string) => void;
  children: ReactNode;
}

/**
 * 设置布局：桌面左侧子导航（真实链接），窄屏（< 768px）改为顶部 Select。
 * 注意：SSR 与首帧一律按桌面渲染，挂载后窄屏才切换为 Select（避免水合分叉），窄屏首帧会有一次布局切换。
 * activeKey 不在 nav 中时，窄屏 Select 显示占位文案。
 */
export function SettingsLayout({ title, nav, activeKey, onNavigate, children }: SettingsLayoutProps): ReactElement {
  const t = useTranslations('glint.page');
  const { token } = theme.useToken();
  const narrow = useNarrow();
  const label = t('settingsNav');
  return (
    <div>
      <h1 style={{ margin: `0 0 ${space[3]}px`, fontSize: fontSize.h1, fontWeight: 600, color: token.colorText, lineHeight: 1.3 }}>{title}</h1>
      <div style={{ display: 'flex', flexDirection: narrow ? 'column' : 'row', gap: narrow ? space[3] : space[5], alignItems: 'flex-start' }}>
        {narrow ? (
          <Select
            aria-label={label} style={{ width: '100%' }} placeholder={t('settingsNavPlaceholder')}
            value={nav.some((n) => n.key === activeKey) ? activeKey : undefined}
            options={nav.map((n) => ({ value: n.key, label: n.label }))}
            onChange={(k) => { const n = nav.find((x) => x.key === k); if (n) onNavigate(n.path); }}
          />
        ) : (
          <nav aria-label={label} style={{ flex: 'none', width: pageSize.settingsNavWidth, display: 'flex', flexDirection: 'column', gap: space[0] }}>
            {nav.map((n) => {
              const Icon = n.icon;
              const active = n.key === activeKey;
              return (
                <a
                  key={n.key} href={n.path} aria-current={active ? 'page' : undefined}
                  onClick={(e) => { if (!isPlainClick(e)) return; e.preventDefault(); onNavigate(n.path); }}
                  style={{
                    display: 'flex', alignItems: 'center', gap: space[1], padding: `${space[1]}px ${space[2]}px`,
                    borderRadius: token.borderRadius, fontWeight: active ? 600 : 400,
                    // 选中态与侧栏菜单一致：选中文字对选中底 ≥ 4.5（亮暗两种模式）
                    color: active ? 'var(--glint-selected-text)' : token.colorText,
                    background: active ? 'var(--glint-selected-bg)' : 'transparent',
                  }}
                >
                  <Icon size={16} aria-hidden />
                  {n.label}
                </a>
              );
            })}
          </nav>
        )}
        <div style={{ flex: 1, minWidth: 0, width: narrow ? '100%' : undefined, display: 'flex', flexDirection: 'column', gap: space[4] }}>{children}</div>
      </div>
    </div>
  );
}
