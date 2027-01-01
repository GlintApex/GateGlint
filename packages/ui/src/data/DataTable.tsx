// packages/ui/src/data/DataTable.tsx
import { useCallback, useLayoutEffect, useMemo, useState, type ReactElement, type ReactNode } from 'react';
import { Table, type TableProps } from 'antd';
import { useTranslations } from 'next-intl';
import { readStorage, writeStorage } from '../storage';
import { space } from '../theme/tokens';
import { ColumnSettings } from './ColumnSettings';
import { ResizableHeaderCell } from './ResizableHeaderCell';
import {
  applyPrefs, emptyPrefs, move, parsePrefs, prefsKey, setVisible, settingsRows,
  type Density, type GlintColumn, type TablePrefs,
} from './tablePrefs';

export interface DataTableProps<T> extends Omit<TableProps<T>, 'columns' | 'size'> {
  columns: GlintColumn<T>[];
  /** 传入时偏好（列宽、显示、顺序、行高）按 glint.table.<tableId> 持久化；不传只在内存 */
  tableId?: string;
  /** 拖拽 / 键盘调整列宽，默认开 */
  resizable?: boolean;
  /** 列设置按钮，默认开 */
  settings?: boolean;
  /** 工具栏左侧的额外内容（例如导出按钮） */
  toolbarExtra?: ReactNode;
}

const HEADER = { header: { cell: ResizableHeaderCell } };

/**
 * 数据表格：antd Table + 列宽拖拽 + 列设置 + 行高。
 * 偏好合并逻辑在 tablePrefs（纯函数）；存储不可用时静默降级为只在内存生效。
 * 只支持一层列（不支持 children 分组表头）。
 */
export function DataTable<T extends object>({ columns, tableId, resizable = true, settings = true, toolbarExtra, ...table }: DataTableProps<T>): ReactElement {
  const t = useTranslations('glint.data');
  // 渲染期不读存储：SSR 与水合首帧一致（都用默认偏好），挂载后再读（与 AppShell / OrgScope 一致）
  const [prefs, setPrefs] = useState<TablePrefs>(emptyPrefs);
  // 布局 effect：纯客户端挂载时不闪默认列；tableId 变化时重新读取。读取只 setPrefs、不写存储，不会用默认值覆盖已存偏好
  useLayoutEffect(() => {
    setPrefs(tableId ? parsePrefs(readStorage(prefsKey(tableId))) : emptyPrefs());
  }, [tableId]);

  const update = useCallback((next: TablePrefs, persist = true): void => {
    setPrefs(next);
    if (tableId && persist) writeStorage(prefsKey(tableId), JSON.stringify(next));
  }, [tableId]);

  const shown = useMemo(() => applyPrefs(columns, prefs), [columns, prefs]);
  const antdColumns = useMemo(() => shown.map(({ id, col }) => {
    const { hideable: _h, defaultHidden: _d, minWidth, ...rest } = col;
    if (!resizable) return rest;
    const title = typeof col.title === 'string' ? col.title : id;
    return {
      ...rest,
      onHeaderCell: (c: unknown) => ({
        ...(col.onHeaderCell?.(c as never) ?? {}),
        width: col.width, minWidth, resizeLabel: t('resizeColumn', { title }),
        onResizeWidth: (w: number, commit: boolean) => update({ ...prefs, widths: { ...prefs.widths, [id]: w } }, commit),
      }),
    };
  }), [shown, resizable, prefs, update, t]);

  const showBar = settings || toolbarExtra;
  return (
    <div>
      {showBar && (
        <div role="toolbar" aria-label={t('columnSettings')}
          style={{ display: 'flex', justifyContent: 'flex-end', alignItems: 'center', gap: space[2], marginBlockEnd: space[2] }}>
          {toolbarExtra}
          {settings && (
            <ColumnSettings
              rows={settingsRows(columns, prefs)} density={prefs.density}
              onVisible={(id, v) => update(setVisible(prefs, columns, id, v))}
              onMove={(id, d) => update(move(prefs, columns, id, d))}
              onDensity={(d: Density) => update({ ...prefs, density: d })}
              onReset={() => update(emptyPrefs())}
            />
          )}
        </div>
      )}
      <Table<T>
        {...table}
        columns={antdColumns as TableProps<T>['columns']}
        size={prefs.density === 'compact' ? 'small' : 'middle'}
        tableLayout={resizable ? 'fixed' : table.tableLayout}
        components={resizable ? { ...table.components, ...HEADER } : table.components}
      />
    </div>
  );
}
