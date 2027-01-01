// packages/ui/src/data/ColumnSettings.tsx
import type { ReactElement, ReactNode } from 'react';
import { Button, Checkbox, Popover, Segmented, Typography } from 'antd';
import { ArrowDown, ArrowUp, Settings2 } from 'lucide-react';
import { useTranslations } from 'next-intl';
import { space } from '../theme/tokens';
import type { Density } from './tablePrefs';

export interface ColumnSettingsRow { id: string; title: ReactNode; visible: boolean; hideable: boolean; fixed: boolean }

export interface ColumnSettingsProps {
  rows: ColumnSettingsRow[];
  density: Density;
  onVisible: (id: string, visible: boolean) => void;
  onMove: (id: string, delta: -1 | 1) => void;
  onDensity: (d: Density) => void;
  onReset: () => void;
}

/** 列设置：显示/隐藏、上移/下移（固定列不动）、行高、恢复默认。纯受控。 */
export function ColumnSettings({ rows, density, onVisible, onMove, onDensity, onReset }: ColumnSettingsProps): ReactElement {
  const t = useTranslations('glint.data');
  const movable = rows.filter((r) => !r.fixed).map((r) => r.id);
  const visibleHideable = rows.filter((r) => r.visible && r.hideable).length;
  const label = (r: ColumnSettingsRow): string => (typeof r.title === 'string' ? r.title : r.id);

  const content = (
    <div style={{ minWidth: 240, display: 'flex', flexDirection: 'column', gap: space[2] }}>
      <Typography.Text type="secondary">{t('columns')}</Typography.Text>
      <ul style={{ listStyle: 'none', margin: 0, padding: 0, display: 'flex', flexDirection: 'column', gap: space[1] }}>
        {rows.map((r) => {
          const i = movable.indexOf(r.id);
          // 最后一个可见的可隐藏列不能取消勾选
          const lastOne = r.visible && r.hideable && visibleHideable <= 1;
          return (
            <li key={r.id} style={{ display: 'flex', alignItems: 'center', gap: space[1] }}>
              <Checkbox
                checked={r.visible} disabled={!r.hideable || lastOne}
                onChange={(e) => onVisible(r.id, e.target.checked)} style={{ flex: 1 }}
              >{r.title}</Checkbox>
              {!r.fixed && (
                <>
                  <Button size="small" type="text" icon={<ArrowUp size={14} />} aria-label={t('moveUp', { title: label(r) })}
                    disabled={i <= 0} onClick={() => onMove(r.id, -1)} />
                  <Button size="small" type="text" icon={<ArrowDown size={14} />} aria-label={t('moveDown', { title: label(r) })}
                    disabled={i < 0 || i >= movable.length - 1} onClick={() => onMove(r.id, 1)} />
                </>
              )}
            </li>
          );
        })}
      </ul>
      <Typography.Text type="secondary">{t('density')}</Typography.Text>
      <Segmented<Density> size="small" value={density} onChange={onDensity}
        options={[{ label: t('densityDefault'), value: 'default' }, { label: t('densityCompact'), value: 'compact' }]} />
      <Button size="small" onClick={onReset} style={{ alignSelf: 'flex-start' }}>{t('reset')}</Button>
    </div>
  );
  return (
    <Popover trigger="click" placement="bottomRight" content={content}>
      <Button size="small" icon={<Settings2 size={14} />} aria-label={t('columnSettings')} />
    </Popover>
  );
}
