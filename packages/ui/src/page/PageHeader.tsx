import type { ReactElement, ReactNode } from 'react';
import { Breadcrumb, theme } from 'antd';
import { useTranslations } from 'next-intl';
import { fontSize, space } from '../theme/tokens';
import { isPlainClick } from '../shell/ShellContext';

export interface PageHeaderProps {
  title: ReactNode; description?: ReactNode; actions?: ReactNode;
  breadcrumbs?: { label: string; path?: string }[]; onNavigate?: (p: string) => void;
}

/**
 * 页头：面包屑（真实链接，普通点击走 onNavigate，修饰键放行）、标题、描述、主操作。
 * 在 AppShell 内通常省略 `breadcrumbs`（顶栏已显示面包屑）；独立使用时才传，
 * 其导航地标名称为"页面路径"，与顶栏的"面包屑"区分。
 */
export function PageHeader({ title, description, actions, breadcrumbs, onNavigate }: PageHeaderProps): ReactElement {
  const tp = useTranslations('glint.page');
  const { token } = theme.useToken();
  const last = (breadcrumbs?.length ?? 0) - 1;
  return (
    <header style={{ marginBlockEnd: space[3] }}>
      {breadcrumbs && breadcrumbs.length > 0 && (
        <Breadcrumb
          aria-label={tp('pageBreadcrumb')}
          style={{ marginBlockEnd: space[1] }}
          items={breadcrumbs.map((b, i) => ({
            key: `${i}-${b.label}`,
            title: b.path !== undefined && i !== last
              ? <a href={b.path} onClick={(e) => { if (!onNavigate || !isPlainClick(e)) return; e.preventDefault(); onNavigate(b.path!); }}>{b.label}</a>
              : b.label,
          }))}
        />
      )}
      <div style={{ display: 'flex', alignItems: 'flex-start', justifyContent: 'space-between', gap: space[2], flexWrap: 'wrap' }}>
        <div style={{ minWidth: 0, flex: '1 1 240px' }}>
          <h1 style={{ margin: 0, fontSize: fontSize.h1, fontWeight: 600, color: token.colorText, lineHeight: 1.3 }}>{title}</h1>
          {description && <div style={{ marginBlockStart: space[0], color: token.colorTextSecondary }}>{description}</div>}
        </div>
        {actions && <div style={{ display: 'flex', gap: space[1], flex: 'none', flexWrap: 'wrap' }}>{actions}</div>}
      </div>
    </header>
  );
}
