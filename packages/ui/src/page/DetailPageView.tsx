import type { ReactElement, ReactNode } from 'react';
import { Tabs, theme } from 'antd';
import { space } from '../theme/tokens';
import { PageHeader, type PageHeaderProps } from './PageHeader';

/** 详情页的基础属性（不含网址标签与前后切换） */
export interface DetailPageViewProps {
  header: PageHeaderProps;
  meta?: { label: ReactNode; value: ReactNode }[];
  tabs: { key: string; label: ReactNode; children: ReactNode }[];
  activeKey?: string;
  onTabChange?: (k: string) => void;
}

/** 详情页视图（DetailPage 的基础实现）：头部信息（元信息列表）+ 分区标签页；传 activeKey 时受控 */
export function DetailPageView({ header, meta, tabs, activeKey, onTabChange }: DetailPageViewProps): ReactElement {
  const { token } = theme.useToken();
  return (
    <div>
      <PageHeader {...header} />
      {meta && meta.length > 0 && (
        <dl style={{ display: 'flex', flexWrap: 'wrap', gap: `${space[1]}px ${space[4]}px`, margin: `0 0 ${space[3]}px` }}>
          {meta.map((m, i) => (
            <div key={typeof m.label === 'string' ? m.label : i} style={{ display: 'flex', gap: space[1] }}>
              <dt style={{ color: token.colorTextSecondary }}>{m.label}</dt>
              <dd style={{ margin: 0, color: token.colorText }}>{m.value}</dd>
            </div>
          ))}
        </dl>
      )}
      <Tabs
        items={tabs}
        {...(activeKey !== undefined ? { activeKey } : {})}
        onChange={onTabChange}
      />
    </div>
  );
}
