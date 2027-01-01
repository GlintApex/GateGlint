import { useEffect, type Key, type MouseEvent, type ReactElement } from 'react';
import type { TableProps } from 'antd';
import type { SorterResult } from 'antd/es/table/interface';
import { isPlainClick, useShellApp } from '../shell/ShellContext';
import { useUrlState } from '../nav/useUrlState';
import { rememberReturn } from '../nav/useReturnTo';
import { useRestoreScroll } from '../nav/scroll';
import { LIST_URL_SCHEMA } from './listUrl';
import { ListPageView } from './ListPageView';
import type { ListPageProps } from './ListPage';

/** 行点击时忽略的交互元素 */
const INTERACTIVE = 'button, input, label, select, textarea, [role="button"], [role="checkbox"], .ant-checkbox-wrapper, .ant-dropdown-trigger';

type ListUrl = { q: string; page: number; size: number; sort: string; order: '' | 'ascend' | 'descend' };

/** urlState 模式下表格的受控分页 / 排序，以及把变化写回网址（排序或改每页条数时回到第 1 页） */
function urlTableProps<T>(table: TableProps<T>, url: ListUrl, setUrl: (p: Partial<ListUrl>) => void): Partial<TableProps<T>> {
  const colKey = (c: { key?: Key; dataIndex?: unknown }): string => String(c.key ?? (Array.isArray(c.dataIndex) ? c.dataIndex.join('.') : c.dataIndex ?? ''));
  const basePg = typeof table.pagination === 'object' ? table.pagination : {};
  return {
    columns: table.columns?.map((c) => (c.sorter && !('sortOrder' in c)
      ? { ...c, sortOrder: url.sort && colKey(c as { key?: Key; dataIndex?: unknown }) === url.sort && url.order ? url.order : null }
      : c)),
    pagination: table.pagination === false ? false : { ...basePg, current: url.page, ...(url.size ? { pageSize: url.size } : {}) },
    onChange: (pg, filters, sorter, extra) => {
      const s = (Array.isArray(sorter) ? sorter[0] : sorter) as SorterResult<T> | undefined;
      const order = s?.order ?? '';
      const size = pg.pageSize && pg.pageSize !== (basePg.pageSize ?? basePg.defaultPageSize ?? 10) ? pg.pageSize : 0;
      const reset = extra.action === 'sort' || size !== url.size;
      setUrl({
        page: reset ? 1 : pg.current ?? 1, size,
        sort: order && s ? colKey({ key: s.columnKey, dataIndex: s.field }) : '', order,
      });
      table.onChange?.(pg, filters, sorter, extra);
    },
  };
}

/** ListPage 的网址同步与行跳转（传 urlState 或 rowHref 时按需加载）：把网址状态换算成 ListPageView 的属性 */
export function ListPageNav<T extends object>({ urlState, rowHref, returnKey = 'list', initialSearch, ...p }: ListPageProps<T>): ReactElement {
  const shell = useShellApp();
  const [url, setUrl] = useUrlState(LIST_URL_SCHEMA, { initialSearch });
  const { search, table } = p;
  // 网址中的搜索词变化（输入、前进后退、打开分享链接）时同步给页面
  const urlQ = urlState && search ? url.q : null;
  useEffect(() => {
    if (urlQ !== null && urlQ !== search?.value) search?.onChange(urlQ);
  // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [urlQ]);
  const data = table.dataSource ?? [];
  const loading = typeof table.loading === 'object' ? !!table.loading?.spinning : !!table.loading;
  useRestoreScroll(rowHref ? returnKey : null, !loading && p.error == null && data.length > 0);

  const tbl: TableProps<T> = { ...table, ...(urlState ? urlTableProps(table, url, setUrl) : {}) };
  if (rowHref) {
    tbl.onRow = (row, i) => {
      const base = table.onRow?.(row, i) ?? {};
      return {
        ...base,
        style: { cursor: 'pointer', ...base.style },
        onClick: (e: MouseEvent<HTMLElement>) => {
          base.onClick?.(e);
          const el = e.target as Element;
          // 行内链接自己导航（next/link 等会 preventDefault；修饰键新标签页亦然）：只记住列表状态
          if (el.closest('a')) { rememberReturn(returnKey); return; }
          if (e.defaultPrevented || !isPlainClick(e) || el.closest(INTERACTIVE) || window.getSelection()?.toString()) return;
          rememberReturn(returnKey);
          const href = rowHref(row);
          if (shell?.navigate) shell.navigate(href); else window.location.assign(href);
        },
      };
    };
  }
  const srch = urlQ !== null && search
    ? { ...search, value: urlQ, onChange: (v: string) => setUrl({ q: v, page: 1 }, { replace: true }) }
    : search;
  return <ListPageView<T> {...p} search={srch} table={tbl} />;
}
