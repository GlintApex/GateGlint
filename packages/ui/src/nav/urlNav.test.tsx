import { useEffect, useState, type ReactElement, type ReactNode } from 'react';
import { renderToString } from 'react-dom/server';
import { hydrateRoot } from 'react-dom/client';
import { NextIntlClientProvider } from 'next-intl';
import zh from '../../messages/zh.json';
import { describe, it, expect, vi, beforeEach, afterEach } from 'vitest';
import { act, fireEvent, renderHook, screen, waitFor, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import type { ColumnsType } from 'antd/es/table';
import { renderUI } from '../../test/render';
import { parseUrlState, useUrlState } from './useUrlState';
import { useReturnTo, rememberReturn, returnHref } from './useReturnTo';
import { ListPage } from '../page/ListPage';
import { DetailPage } from '../page/DetailPage';
import { ShellAppContext } from '../shell/ShellContext';
import { ListPageNav } from '../page/ListPageNav';
import { DetailPageNav } from '../page/DetailPageNav';
import { LIST_URL_SCHEMA } from '../page/listUrl';

const Intl = ({ children }: { children: ReactNode }): ReactElement => <NextIntlClientProvider locale="zh" messages={zh}>{children}</NextIntlClientProvider>;

const SCHEMA = {
  q: { type: 'string', default: '' },
  page: { type: 'number', default: 1 },
  archived: { type: 'boolean', default: false },
  status: { type: 'enum', values: ['all', 'active', 'disabled'], default: 'all' },
} as const;

const go = (url: string): void => window.history.replaceState(null, '', url);
const search = (): string => window.location.search;

beforeEach(() => { go('/'); window.sessionStorage.clear(); });

/** ListPage / DetailPage 的网址能力按需加载：渲染后等懒加载模块就位 */
const settle = (): Promise<void> => act(async () => {
  await Promise.all([import('../page/ListPageNav'), import('../page/DetailPageNav')]);
  await new Promise((r) => setTimeout(r, 0));
});

describe('useUrlState', () => {
  it('解析网址参数，缺失取默认值，类型不符回退默认值', () => {
    expect(parseUrlState(SCHEMA, '')).toEqual({ q: '', page: 1, archived: false, status: 'all' });
    expect(parseUrlState(SCHEMA, '?q=ab&page=3&archived=true&status=active')).toEqual({ q: 'ab', page: 3, archived: true, status: 'active' });
    expect(parseUrlState(SCHEMA, '?page=abc&archived=maybe&status=bogus')).toEqual({ q: '', page: 1, archived: false, status: 'all' });
    expect(parseUrlState(SCHEMA, '?page=&archived=1')).toMatchObject({ page: 1, archived: true });
  });

  it('写入只改 patch 中的参数，不影响其它参数；等于默认值的参数从网址移除；默认 pushState', () => {
    go('/list?keep=1&status=active#h');
    const push = vi.spyOn(window.history, 'pushState');
    const { result } = renderHook(() => useUrlState(SCHEMA));
    expect(result.current[0].status).toBe('active');
    act(() => result.current[1]({ page: 2, status: 'all' }));
    expect(push).toHaveBeenCalledTimes(1);
    expect(window.location.pathname).toBe('/list');
    expect(search()).toBe('?keep=1&page=2');
    expect(window.location.hash).toBe('#h');
    expect(result.current[0]).toEqual({ q: '', page: 2, archived: false, status: 'all' });
    push.mockRestore();
  });

  it('运行时忽略 schema 之外的键', () => {
    const { result } = renderHook(() => useUrlState({ page: SCHEMA.page }));
    act(() => result.current[1]({ page: 2, bogus: 'x' } as never));
    expect(search()).toBe('?page=2');
  });

  it('replace: true 用 replaceState；与当前网址相同时不写', () => {
    const push = vi.spyOn(window.history, 'pushState');
    const replace = vi.spyOn(window.history, 'replaceState');
    const { result } = renderHook(() => useUrlState(SCHEMA));
    act(() => result.current[1]({ q: 'x' }, { replace: true }));
    expect(replace).toHaveBeenCalledTimes(1);
    expect(push).not.toHaveBeenCalled();
    act(() => result.current[1]({ q: 'x' }));
    expect(push).not.toHaveBeenCalled();
    push.mockRestore();
    replace.mockRestore();
  });

  it('前进后退（popstate）后取值更新；相关参数不变时 values 引用不变', () => {
    const { result } = renderHook(() => useUrlState(SCHEMA));
    const first = result.current[0];
    act(() => { go('/?other=1'); window.dispatchEvent(new PopStateEvent('popstate')); });
    expect(result.current[0]).toBe(first);
    act(() => { go('/?page=5'); window.dispatchEvent(new PopStateEvent('popstate')); });
    expect(result.current[0].page).toBe(5);
  });

  it('多个 hook 共享网址：一处写入另一处同步', () => {
    const a = renderHook(() => useUrlState(SCHEMA));
    const b = renderHook(() => useUrlState({ page: SCHEMA.page }));
    act(() => a.result.current[1]({ page: 4 }));
    expect(b.result.current[0].page).toBe(4);
  });
});

describe('useReturnTo', () => {
  it('没有记录（直接打开详情）时返回 fallback；记住后返回原查询串（允许 locale 前缀）', async () => {
    const { result } = renderHook(() => useReturnTo('members'));
    expect(result.current.href('/o/acme/members')).toBe('/o/acme/members');
    go('/zh/o/acme/members?q=al&page=3');
    act(() => result.current.remember());
    expect(result.current.href('/o/acme/members')).toBe('/o/acme/members?q=al&page=3');
    // 路径不同（另一个列表）时不套用
    expect(result.current.href('/o/acme/apps')).toBe('/o/acme/apps');
    // key 隔离
    expect(returnHref('apps', '/o/acme/members')).toBe('/o/acme/members');
  });

  it('回到记住的网址时恢复滚动位置；一次性、查询串不同时清除、30 分钟过期', () => {
    const scrollTo = vi.fn();
    const orig = window.scrollTo;
    window.scrollTo = scrollTo as unknown as typeof window.scrollTo;
    go('/list?page=2');
    Object.defineProperty(window, 'scrollY', { value: 640, configurable: true });
    rememberReturn('list');
    const { result } = renderHook(() => useReturnTo('list'));
    go('/list?page=2');
    expect(result.current.restoreScroll()).toBe(true);
    expect(scrollTo).toHaveBeenCalledWith(0, 640);
    expect(result.current.restoreScroll()).toBe(false);
    // 经菜单回到同一列表的另一查询串：不恢复，且清除记录（之后回到原查询串也不再跳到过时位置）
    rememberReturn('list');
    go('/list?page=3');
    expect(result.current.restoreScroll()).toBe(false);
    go('/list?page=2');
    expect(result.current.restoreScroll()).toBe(false);
    // 超过 30 分钟的记录不恢复
    rememberReturn('list');
    const now = Date.now();
    const spy = vi.spyOn(Date, 'now').mockReturnValue(now + 31 * 60 * 1000);
    expect(result.current.restoreScroll()).toBe(false);
    spy.mockRestore();
    expect(scrollTo).toHaveBeenCalledTimes(1);
    // 返回链接不受滚动记录清除的影响
    expect(result.current.href('/list')).toBe('/list?page=2');
    window.scrollTo = orig;
    Object.defineProperty(window, 'scrollY', { value: 0, configurable: true });
  });
});

interface Row { id: string; name: string; n: number }
const ROWS: Row[] = Array.from({ length: 25 }, (_, i) => ({ id: `r${i}`, name: `项目 ${i}`, n: i }));
const COLUMNS: ColumnsType<Row> = [
  { title: '名称', dataIndex: 'name', render: (v: string, r) => <a href={`/p/${r.id}`} onClick={(e) => e.preventDefault()}>{v}</a> },
  { title: '数量', dataIndex: 'n', sorter: (a, b) => a.n - b.n },
];

describe('ListPage 网址同步与返回列表', () => {
  it('urlState：从网址还原搜索词与页码；输入写回网址（replace）并回到第 1 页', async () => {
    go('/list?q=%E9%A1%B9&page=2');
    const onSearch = vi.fn();
    renderUI(<ListPage<Row> header={{ title: '项目' }} urlState search={{ value: '', onChange: onSearch }}
      table={{ columns: COLUMNS, dataSource: ROWS, rowKey: 'id', pagination: { pageSize: 10 } }} />);
    await settle();
    expect(onSearch).toHaveBeenCalledWith('项');
    expect((screen.getByRole('searchbox') as HTMLInputElement).value).toBe('项');
    expect(document.querySelector('.ant-pagination-item-active')?.textContent).toBe('2');
    const replace = vi.spyOn(window.history, 'replaceState');
    fireEvent.change(screen.getByRole('searchbox'), { target: { value: '项目 1' } });
    expect(replace).toHaveBeenCalled();
    expect(new URLSearchParams(search()).get('q')).toBe('项目 1');
    expect(new URLSearchParams(search()).get('page')).toBeNull();
    expect(onSearch).toHaveBeenLastCalledWith('项目 1');
    replace.mockRestore();
  });

  it('urlState：翻页与排序写入网址；前进后退还原', async () => {
    go('/list');
    renderUI(<ListPage<Row> header={{ title: '项目' }} urlState table={{ columns: COLUMNS, dataSource: ROWS, rowKey: 'id', pagination: { pageSize: 10 } }} />);
    await settle();
    await userEvent.click(screen.getByTitle('3'));
    expect(search()).toBe('?page=3');
    await userEvent.click(screen.getByText('数量'));
    expect(new URLSearchParams(search()).get('sort')).toBe('n');
    expect(new URLSearchParams(search()).get('order')).toBe('ascend');
    expect(new URLSearchParams(search()).get('page')).toBeNull();
    act(() => { go('/list?page=2'); window.dispatchEvent(new PopStateEvent('popstate')); });
    await waitFor(() => expect(document.querySelector('.ant-pagination-item-active')?.textContent).toBe('2'));
    expect(document.querySelector('.ant-table-column-sort')).toBeNull();
  });

  it('rowHref：点击行记住列表网址并经外壳导航；点击行内链接只记住；复选框不跳转', async () => {
    go('/zh/list?page=2');
    const navigate = vi.fn();
    renderUI(
      <ShellAppContext.Provider value={{ name: 'X', logo: null, navigate, hrefOf: (p) => `/zh${p}` }}>
        <ListPage<Row> header={{ title: '项目' }} rowHref={(r) => `/p/${r.id}`} returnKey="projects" bulkActions={() => null}
          table={{ columns: COLUMNS, dataSource: ROWS.slice(0, 3), rowKey: 'id' }} />
      </ShellAppContext.Provider>,
    );
    await settle();
    const row = screen.getByText('项目 1').closest('tr')!;
    await userEvent.click(within(row).getAllByRole('cell')[2]!);
    expect(navigate).toHaveBeenCalledWith('/p/r1');
    expect(returnHref('projects', '/list')).toBe('/list?page=2');
    navigate.mockClear();
    window.sessionStorage.clear();
    await userEvent.click(within(row).getByRole('link', { name: '项目 1' }));
    expect(navigate).not.toHaveBeenCalled();
    expect(returnHref('projects', '/list')).toBe('/list?page=2');
    await userEvent.click(within(row).getByRole('checkbox'));
    expect(navigate).not.toHaveBeenCalled();
  });

  it('rowHref：数据加载后恢复记住的滚动位置', async () => {
    const scrollTo = vi.fn();
    const orig = window.scrollTo;
    window.scrollTo = scrollTo as unknown as typeof window.scrollTo;
    go('/list?page=2');
    Object.defineProperty(window, 'scrollY', { value: 300, configurable: true });
    rememberReturn('list');
    Object.defineProperty(window, 'scrollY', { value: 0, configurable: true });
    function Loader(): ReactElement {
      const [ready, setReady] = useState(false);
      return (
        <>
          <button onClick={() => setReady(true)}>load</button>
          <ListPage<Row> header={{ title: '项目' }} rowHref={(r) => `/p/${r.id}`} table={{ columns: COLUMNS, dataSource: ready ? ROWS : [], loading: !ready, rowKey: 'id' }} />
        </>
      );
    }
    renderUI(<Loader />);
    await settle();
    expect(scrollTo).not.toHaveBeenCalled();
    fireEvent.click(screen.getByRole('button', { name: 'load' }));
    expect(scrollTo).toHaveBeenCalledWith(0, 300);
    window.scrollTo = orig;
  });
});

describe('DetailPage 网址标签与前后切换', () => {
  const TABS = [{ key: 'overview', label: '概览', children: 'A' }, { key: 'members', label: '成员', children: 'B' }];
  afterEach(() => { go('/'); });

  it('urlState：从网址 tab 还原标签；切换写入网址，默认标签不写', async () => {
    go('/p/1?tab=members&x=1');
    renderUI(<DetailPage header={{ title: '项目' }} tabs={TABS} urlState />);
    await settle();
    expect(screen.getByRole('tab', { name: '成员' }).getAttribute('aria-selected')).toBe('true');
    await userEvent.click(screen.getByRole('tab', { name: '概览' }));
    expect(search()).toBe('?x=1');
    await userEvent.click(screen.getByRole('tab', { name: '成员' }));
    expect(search()).toBe('?x=1&tab=members');
    act(() => { go('/p/1?x=1'); window.dispatchEvent(new PopStateEvent('popstate')); });
    await waitFor(() => expect(screen.getByRole('tab', { name: '概览' }).getAttribute('aria-selected')).toBe('true'));
  });

  it('网址中的 tab 无效时回到第一个标签', async () => {
    go('/p/1?tab=bogus');
    renderUI(<DetailPage header={{ title: '项目' }} tabs={TABS} urlState />);
    await settle();
    expect(screen.getByRole('tab', { name: '概览' }).getAttribute('aria-selected')).toBe('true');
  });

  it('prevNext：渲染上一项 / 下一项链接，外壳内点击走外壳导航；缺一侧时禁用', async () => {
    const navigate = vi.fn();
    renderUI(
      <ShellAppContext.Provider value={{ name: 'X', logo: null, navigate, hrefOf: (p) => `/zh${p}` }}>
        <DetailPage header={{ title: '项目 2' }} tabs={TABS} prevNext={{ prev: { href: '/p/1', label: '项目 1' } }} />
      </ShellAppContext.Provider>,
    );
    await settle();
    const prev = await screen.findByRole('link', { name: '上一项：项目 1' });
    expect(prev.getAttribute('href')).toBe('/zh/p/1');
    await userEvent.click(prev);
    expect(navigate).toHaveBeenCalledWith('/p/1');
    expect(screen.getByRole('button', { name: '没有下一项' })).toHaveProperty('disabled', true);
  });

  it('不传 prevNext 时不渲染前后切换', async () => {
    renderUI(<DetailPage header={{ title: '项目' }} tabs={TABS} />);
    await settle();
    await settle();
    expect(screen.queryByRole('group', { name: '前后切换' })).toBeNull();
  });
});

describe('initialSearch：SSR 与水合首帧即为网址中的状态', () => {
  function Probe({ initialSearch, load }: { initialSearch?: string; load: (page: number) => void }): ReactElement {
    const [s] = useUrlState({ page: LIST_URL_SCHEMA.page }, { initialSearch });
    useEffect(() => { load(s.page); }, [s.page, load]);
    return <span>page:{s.page}</span>;
  }

  async function hydrate(initialSearch: string | undefined): Promise<number[]> {
    go('/list?page=3');
    const calls: number[] = [];
    const load = (p: number): void => { calls.push(p); };
    const html = renderToString(<Probe initialSearch={initialSearch} load={load} />);
    const el = document.createElement('div');
    el.innerHTML = html;
    document.body.appendChild(el);
    const errors = vi.spyOn(console, 'error').mockImplementation(() => {});
    let root: ReturnType<typeof hydrateRoot> | undefined;
    await act(async () => { root = hydrateRoot(el, <Probe initialSearch={initialSearch} load={load} />); });
    expect(el.textContent).toBe('page:3');
    expect(errors).not.toHaveBeenCalled();
    errors.mockRestore();
    act(() => root!.unmount());
    el.remove();
    return calls;
  }

  it('传 initialSearch：服务端 HTML 即为第 3 页，水合后只按第 3 页取数一次（不发出第 1 页请求）', async () => {
    expect(renderToString(<Probe initialSearch="?page=3" load={() => {}} />)).toContain('page:<!-- -->3');
    expect(await hydrate('?page=3')).toEqual([3]);
    // 不带 '?' 也接受
    expect(renderToString(<Probe initialSearch="page=3" load={() => {}} />)).toContain('page:<!-- -->3');
  });

  it('不传 initialSearch：首帧取默认值，水合后才切到网址中的值（对照）', async () => {
    expect(await hydrate(undefined)).toEqual([1, 3]);
  });

  it('ListPage / DetailPage 透传 initialSearch：服务端渲染即为网址中的页码与标签', () => {
    const list = renderToString(<Intl><ListPageNav<Row> header={{ title: '项目' }} urlState initialSearch="?page=3"
      table={{ columns: COLUMNS, dataSource: ROWS, rowKey: 'id', pagination: { pageSize: 10 } }} /></Intl>);
    const box = document.createElement('div');
    box.innerHTML = list;
    expect(box.querySelector('.ant-pagination-item-active')?.textContent).toBe('3');
    const detail = renderToString(<Intl><DetailPageNav header={{ title: '项目' }} urlState initialSearch="?tab=members"
      tabs={[{ key: 'overview', label: '概览', children: 'A' }, { key: 'members', label: '成员', children: 'B' }]} /></Intl>);
    box.innerHTML = detail;
    expect(box.querySelector('[role="tab"][aria-selected="true"]')?.textContent).toBe('成员');
  });
});

