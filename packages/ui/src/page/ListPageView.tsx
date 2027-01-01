import { lazy, Suspense, useEffect, useMemo, useRef, useState, type CSSProperties, type Key, type ReactElement, type ReactNode } from 'react';
import { Button, Input, Skeleton, Table, theme, type TableProps } from 'antd';
import { useTranslations } from 'next-intl';
import { pageSize, shellSize, space, stickyLayer } from '../theme/tokens';
import { EmptyState } from '../primitives/States';
import { ErrorState } from '../primitives/ErrorState';
import type { GlintColumnExtras } from '../data/tablePrefs';
import { PageHeader, type PageHeaderProps } from './PageHeader';
import { StickyToolbar } from './StickyToolbar';
import { useShellApp } from '../shell/ShellContext';
import { useNarrow } from '../shell/useNarrow';

/** antd Table props，列额外允许 GlintColumn 的扩展字段（仅类型放宽，运行时无变化） */
type ListTableProps<T> = Omit<TableProps<T>, 'columns'> & {
  columns?: Array<NonNullable<TableProps<T>['columns']>[number] & GlintColumnExtras>;
};

/** 列表页的基础属性（不含网址同步与行跳转） */
export interface ListPageViewProps<T> {
  header: PageHeaderProps;
  filters?: ReactNode;
  search?: { value: string; onChange: (v: string) => void; placeholder?: string };
  /** antd Table props（columns、dataSource、rowKey、loading、pagination）；配合 dataTable 时列可带 hideable / defaultHidden / minWidth */
  table: ListTableProps<T>;
  error?: unknown;
  onRetry?: () => void;
  empty?: { title?: ReactNode; description?: ReactNode; action?: ReactNode };
  /** 传入时表格开启行选择；选中后显示批量栏 */
  bulkActions?: (selectedKeys: Key[]) => ReactNode;
  /** 传入时用 DataTable 渲染（列宽拖拽、列设置、行高；tableId 决定偏好持久化）；不传时与之前完全一致 */
  dataTable?: { tableId?: string; resizable?: boolean; settings?: boolean; toolbarExtra?: ReactNode };
  /** 工具条右侧的常驻控件（排序、视图切换、导出等）；与搜索、筛选、批量条一起吸顶 */
  toolbarExtra?: ReactNode;
  /**
   * 常驻控制区吸顶（DESIGN.md 第 3 节），默认 true：搜索、筛选、toolbarExtra、批量条（已选计数 / 取消选择）用 StickyToolbar 吸在顶栏下方，
   * 桌面端表头接在工具条下方一起吸顶。传 false 恢复 0.10 及以前的不吸顶布局；传对象可调整：
   * - offsetTop：吸顶位置，默认在 AppShell 内为顶栏高度 52、外壳外为 0；
   * - collapsibleOnNarrow：窄屏筛选折叠，默认 true；
   * - tableHeader：表头协同吸顶，默认 true（窄屏、表格需要横向滚动、或 App 自己传了 table.sticky / scroll.y 时自动不启用）。
   */
  stickyToolbar?: boolean | { offsetTop?: number; collapsibleOnNarrow?: boolean; tableHeader?: boolean };
}

/** 取行的 key，与 antd rowKey（字符串字段名或函数，默认 'key'）一致 */
function rowKeyOf<T>(rowKey: TableProps<T>['rowKey'], row: T): Key | undefined {
  if (typeof rowKey === 'function') return rowKey(row);
  return (row as Record<PropertyKey, unknown>)[(rowKey ?? 'key') as PropertyKey] as Key | undefined;
}

/** 把表头吸顶样式并入 table.styles.header.wrapper（thead）；App 自己的 wrapper 样式优先。styles 为函数时不改动 */
function withStickyHead<T>(table: ListTableProps<T>, head: CSSProperties | null): ListTableProps<T> {
  if (!head || typeof table.styles === 'function') return table;
  const styles = table.styles ?? {};
  return { ...table, styles: { ...styles, header: { ...styles.header, wrapper: { ...head, ...styles.header?.wrapper } } } };
}

// 只有传入 dataTable 时才加载 DataTable（拆成独立块，避免所有列表页为它付出首屏体积）
const LazyDataTable = lazy(() => import('./ListPageDataTable'));

/**
 * 列表页视图（ListPage 的基础实现；网址同步与行跳转由按需加载的 ListPageNav 换算成这里的属性）。
 * 列表页：页头 + 筛选/搜索栏 + 批量栏 + 内容（骨架 / 出错 / 空 / 表格四态）。
 * 出错时保留工具栏（搜索、筛选），仅隐藏批量栏与表格。
 * 选择语义：选中项按 rowKey 记录，数据变化时只保留仍在当前 dataSource 中的 key（仅 key 集合变化才清理）。
 * 因此客户端分页下选择跨页保留；服务端分页下换页后页外的 key 自然被清掉。
 */
export function ListPageView<T extends object>({ header, filters, search, table, error, onRetry, empty, bulkActions, dataTable, toolbarExtra, stickyToolbar }: ListPageViewProps<T>): ReactElement {
  const t = useTranslations('glint');
  const { token } = theme.useToken();
  const [selected, setSelected] = useState<Key[]>([]);
  const data = table.dataSource ?? [];
  const hasError = error !== undefined && error !== null;
  const loading = typeof table.loading === 'object' ? !!table.loading?.spinning : !!table.loading;
  const total = typeof table.pagination === 'object' ? table.pagination.total : undefined;
  const shell = useShellApp();
  const narrow = useNarrow();
  const stickyOpts = stickyToolbar === false ? null : (typeof stickyToolbar === 'object' ? stickyToolbar : {});
  const offsetTop = stickyOpts?.offsetTop ?? (shell ? shellSize.topbarHeight : 0);
  const [toolbarHeight, setToolbarHeight] = useState(0);

  // key 签名：内联新数组但 key 不变时不重复清理
  const keySig = JSON.stringify(data.map((r) => rowKeyOf(table.rowKey, r)));
  const live = useMemo(() => new Set<Key | undefined>(JSON.parse(keySig) as Key[]), [keySig]);
  useEffect(() => {
    setSelected((prev) => {
      const next = prev.filter((k) => live.has(k));
      return next.length === prev.length ? prev : next;
    });
  }, [live]);
  // 渲染期也按当前数据过滤，避免清理生效前的一帧显示过期选择
  const effective = useMemo(() => selected.filter((k) => live.has(k)), [selected, live]);

  // 表头协同吸顶：表头 thead 用 position: sticky，接在工具条下方。外层横向滚动容器（overflowX: auto）会成为滚动容器、让表头吸顶失效，
  // 所以只在表格宽度放得下时把外层改成 overflowX: visible；放不下（需要横向滚动）时保持 auto，表头不吸顶，工具条照常吸顶。
  // 不用 antd 的 sticky：它会渲染 aria-hidden 测量行并克隆表头里的全选复选框（可聚焦，axe aria-hidden-focus），且把表头拆成两张表。
  const scrollRef = useRef<HTMLDivElement>(null);
  const [fits, setFits] = useState(false);
  const scrollY = (table as { scroll?: { y?: unknown } }).scroll?.y;
  const wantStickyHead = stickyOpts !== null && stickyOpts.tableHeader !== false && !narrow
    && table.sticky === undefined && (scrollY === undefined || scrollY === null);
  const stickyHead = wantStickyHead && fits;
  const showTable = !hasError && !(loading && data.length === 0) && !(data.length === 0 && !loading && !(total !== undefined && total > 0));
  useEffect(() => {
    const el = scrollRef.current;
    if (!wantStickyHead || !showTable || !el) { setFits(false); return; }
    const measure = (): void => setFits(el.scrollWidth <= el.clientWidth + 1);
    measure();
    if (typeof ResizeObserver === 'undefined') return;
    const ro = new ResizeObserver(measure);
    ro.observe(el);
    // 表格内容变宽（加载出长文本、列设置显示更多列）不会改变外层尺寸：同时观察 <table>
    const tableEl = el.querySelector('table');
    if (tableEl) ro.observe(tableEl);
    return () => ro.disconnect();
  }, [wantStickyHead, showTable, keySig, table.columns, dataTable]);

  let body: ReactElement | null = null;
  if (hasError) {
    body = <ErrorState onRetry={onRetry} />;
  } else if (loading && data.length === 0) {
    body = <Skeleton active title={false} paragraph={{ rows: 6 }} />;
  } else if (data.length === 0 && !loading && !(total !== undefined && total > 0)) {
    body = <EmptyState title={empty?.title} description={empty?.description} action={empty?.action} />;
  } else {
    // 服务端分页翻过头（total > 0 但本页无数据）时仍显示表格与分页，让用户能翻回去
    // 列多时在容器内横向滚动，窄屏（375px）不撑出页面。不用 antd 的 scroll.x：
    // 它渲染的 aria-hidden 测量行会克隆表头里的全选复选框（可聚焦），触发 axe aria-hidden-focus
    // tabular-nums 会继承到所有单元格：数字列上下对齐（只影响数字字形）
    body = (
      <div ref={scrollRef} style={{ overflowX: stickyHead ? 'visible' : 'auto', fontVariantNumeric: 'tabular-nums' }}>
        {(() => {
          const rowSelection = bulkActions ? {
            ...table.rowSelection,
            selectedRowKeys: effective,
            onChange: (keys: Key[], rows: T[], info: Parameters<NonNullable<NonNullable<TableProps<T>['rowSelection']>['onChange']>>[2]) => {
              setSelected(keys); table.rowSelection?.onChange?.(keys, rows, info);
            },
          } : table.rowSelection;
          const tbl = withStickyHead(table, stickyHead ? { position: 'sticky', top: offsetTop + toolbarHeight, zIndex: stickyLayer.tableHeader } : null);
          if (!dataTable) return <Table<T> {...tbl} rowSelection={rowSelection} />;
          return (
            <Suspense fallback={<Skeleton active title={false} paragraph={{ rows: 6 }} />}>
              <LazyDataTable table={tbl as unknown as TableProps<object>} dataTable={dataTable} rowSelection={rowSelection as TableProps<object>['rowSelection']} />
            </Suspense>
          );
        })()}
      </div>
    );
  }

  const searchNode = search && (
    <Input.Search
      allowClear value={search.value} placeholder={search.placeholder ?? t('common.search')}
      aria-label={search.placeholder ?? t('common.search')}
      onChange={(e) => search.onChange(e.target.value)} style={{ maxWidth: pageSize.searchMaxWidth }}
    />
  );
  const showBulk = !!bulkActions && effective.length > 0 && !hasError;

  if (stickyOpts !== null) {
    const showSticky = filters || search || toolbarExtra || showBulk;
    return (
      <div>
        <PageHeader {...header} />
        {showSticky && (
          <StickyToolbar
            search={searchNode} filters={filters} extra={toolbarExtra}
            selection={showBulk ? { count: effective.length, onClear: () => setSelected([]), actions: bulkActions!(effective) } : undefined}
            offsetTop={offsetTop} collapsibleOnNarrow={stickyOpts.collapsibleOnNarrow} onHeightChange={setToolbarHeight}
          />
        )}
        {body}
      </div>
    );
  }

  // stickyToolbar={false}：0.10 及以前的布局（不吸顶）
  const showToolbar = filters || search || toolbarExtra;
  return (
    <div>
      <PageHeader {...header} />
      {showToolbar && (
        <div style={{ display: 'flex', flexWrap: 'wrap', alignItems: 'center', gap: space[2], marginBlockEnd: space[3] }}>
          {searchNode}
          {filters}
          {toolbarExtra && <div style={{ display: 'flex', flexWrap: 'wrap', alignItems: 'center', gap: space[2], marginInlineStart: 'auto' }}>{toolbarExtra}</div>}
        </div>
      )}
      {showBulk && (
        <div
          role="toolbar" aria-label={t('page.bulkBar')}
          style={{
            display: 'flex', flexWrap: 'wrap', alignItems: 'center', gap: space[2], marginBlockEnd: space[2],
            padding: `${space[1]}px ${space[2]}px`, background: token.colorFillTertiary, borderRadius: token.borderRadius,
          }}
        >
          <span aria-live="polite">{t('page.selectedCount', { count: effective.length })}</span>
          {bulkActions!(effective)}
          <Button type="link" size="small" onClick={() => setSelected([])}>{t('page.clearSelection')}</Button>
        </div>
      )}
      {body}
    </div>
  );
}
