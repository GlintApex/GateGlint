import { useState, type ReactElement } from 'react';
import { describe, it, expect, vi, afterEach } from 'vitest';
import { screen, waitFor, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { renderUI } from '../../test/render';
import { ShellAppContext } from '../shell/ShellContext';
import { shellSize, stickyLayer } from '../theme/tokens';
import { StickyToolbar } from './StickyToolbar';
import { ListPage } from './ListPage';
import { ActionDialog } from '../primitives/ActionDialog';

function mockNarrow(narrow: boolean): () => void {
  const orig = window.matchMedia;
  window.matchMedia = ((q: string) => ({
    matches: q.includes('max-width: 767px') ? narrow : false, media: q, onchange: null,
    addEventListener() {}, removeEventListener() {}, addListener() {}, removeListener() {}, dispatchEvent: () => false,
  })) as unknown as typeof window.matchMedia;
  return () => { window.matchMedia = orig; };
}

/** 外壳上下文（只需非 null：StickyToolbar 据此取顶栏高度作默认 offsetTop） */
const inShell = (ui: ReactElement): ReactElement => (
  <ShellAppContext.Provider value={{ name: 'App', logo: null }}>{ui}</ShellAppContext.Provider>
);

const bar = (): HTMLElement => document.querySelector('[data-glint-sticky-toolbar]') as HTMLElement;

let restore: (() => void) | null = null;
afterEach(() => { restore?.(); restore = null; });

describe('StickyToolbar', () => {
  it('外壳内默认吸在顶栏下方（top = 顶栏高度），层级低于顶栏；有底色与分隔线（CSS 变量）', () => {
    renderUI(inShell(<StickyToolbar search={<input aria-label="搜索" />} />));
    const s = bar().style;
    expect(s.position).toBe('sticky');
    expect(s.top).toBe(`${shellSize.topbarHeight}px`);
    expect(Number(s.zIndex)).toBe(stickyLayer.toolbar);
    expect(stickyLayer.toolbar).toBeLessThan(stickyLayer.topbar);
    expect(stickyLayer.tableHeader).toBeLessThan(stickyLayer.toolbar);
    expect(s.background).toBe('var(--glint-bg)');
    expect(s.borderBlockEnd).toContain('var(--glint-border)');
  });
  it('外壳外默认 top 0；offsetTop 可覆盖；sticky=false 不吸顶', () => {
    const { unmount } = renderUI(<StickyToolbar search={<input aria-label="搜索" />} />);
    expect(bar().style.top).toBe('0px');
    unmount();
    const r2 = renderUI(inShell(<StickyToolbar offsetTop={96} search={<input aria-label="搜索" />} />));
    expect(bar().style.top).toBe('96px');
    r2.unmount();
    renderUI(<StickyToolbar sticky={false} search={<input aria-label="搜索" />} />);
    expect(bar().style.position).toBe('');
  });
  it('桌面：搜索、筛选、extra 同时可见，没有折叠按钮', () => {
    renderUI(<StickyToolbar search={<input aria-label="搜索" />} filters={<span>状态筛选</span>} extra={<button>视图</button>} />);
    expect(screen.getByLabelText('搜索')).toBeTruthy();
    expect(screen.getByText('状态筛选')).toBeTruthy();
    expect(screen.getByRole('button', { name: '视图' })).toBeTruthy();
    expect(screen.queryByRole('button', { name: /筛\s?选/ })).toBeNull();
  });
  it('窄屏：筛选折叠到按钮后（aria-expanded / aria-controls），搜索仍可见；展开后筛选面板限高', async () => {
    restore = mockNarrow(true);
    renderUI(<StickyToolbar search={<input aria-label="搜索" />} filters={<span>状态筛选</span>} />);
    const toggle = await screen.findByRole('button', { name: /筛\s?选/ });
    expect(toggle.getAttribute('aria-expanded')).toBe('false');
    const panel = document.getElementById(toggle.getAttribute('aria-controls')!)!;
    expect(panel.hidden).toBe(true);
    expect(panel.style.display).toBe('none');
    expect(screen.getByLabelText('搜索')).toBeTruthy();
    await userEvent.click(toggle);
    expect(toggle.getAttribute('aria-expanded')).toBe('true');
    expect(panel.hidden).toBe(false);
    expect(panel.style.display).toBe('flex');
    expect(panel.style.maxHeight).toBe('25vh');
    expect(panel.style.overflowY).toBe('auto');
  });
  it('窄屏 collapsibleOnNarrow=false：筛选直接显示', async () => {
    restore = mockNarrow(true);
    renderUI(<StickyToolbar collapsibleOnNarrow={false} filters={<span>状态筛选</span>} />);
    await waitFor(() => expect(screen.getByText('状态筛选')).toBeTruthy());
    expect(screen.queryByRole('button', { name: /筛\s?选/ })).toBeNull();
  });
  it('批量：count 为 0 时不显示批量条', () => {
    renderUI(<StickyToolbar selection={{ count: 0, onClear() {}, actions: <button>批准</button> }} />);
    expect(screen.queryByRole('toolbar')).toBeNull();
  });
  it('批量：count > 0 时显示批量条（已选计数 aria-live、操作、取消选择）', async () => {
    const onClear = vi.fn();
    renderUI(<StickyToolbar selection={{ count: 2, onClear, actions: <button>批准</button> }} />);
    const tb = screen.getByRole('toolbar', { name: '批量操作' });
    expect(within(tb).getByText('已选择 2 项').getAttribute('aria-live')).toBe('polite');
    expect(within(tb).getByRole('button', { name: '批准' })).toBeTruthy();
    await userEvent.click(within(tb).getByRole('button', { name: /^取\s?消\s?选\s?择$/ }));
    expect(onClear).toHaveBeenCalledTimes(1);
  });
  it('onHeightChange：挂载时上报高度，卸载时上报 0', () => {
    const onH = vi.fn();
    const { unmount } = renderUI(<StickyToolbar search={<input aria-label="搜索" />} onHeightChange={onH} />);
    expect(onH).toHaveBeenCalled();
    unmount();
    expect(onH).toHaveBeenLastCalledWith(0);
  });
  it('滚过原位置（哨兵离开吸顶线）后加阴影', async () => {
    let cb: ((e: Partial<IntersectionObserverEntry>[]) => void) | null = null;
    let opts: IntersectionObserverInit | undefined;
    const orig = (globalThis as { IntersectionObserver?: unknown }).IntersectionObserver;
    (globalThis as { IntersectionObserver?: unknown }).IntersectionObserver = class {
      constructor(c: typeof cb, o?: IntersectionObserverInit) { cb = c; opts = o; }
      observe() {} disconnect() {} unobserve() {}
    };
    try {
      renderUI(inShell(<StickyToolbar search={<input aria-label="搜索" />} />));
      expect(opts?.rootMargin).toBe(`-${shellSize.topbarHeight}px 0px 0px 0px`);
      expect(bar().style.boxShadow).toBe('none');
      cb!([{ isIntersecting: false, boundingClientRect: { top: 10 } as DOMRectReadOnly }]);
      await waitFor(() => expect(bar().style.boxShadow).not.toBe('none'));
      expect(bar().hasAttribute('data-stuck')).toBe(true);
      // 哨兵在视口下方（尚未滚到）不算吸住
      cb!([{ isIntersecting: false, boundingClientRect: { top: 2000 } as DOMRectReadOnly }]);
      await waitFor(() => expect(bar().style.boxShadow).toBe('none'));
    } finally {
      (globalThis as { IntersectionObserver?: unknown }).IntersectionObserver = orig;
    }
  });
});

interface Row { id: string; name: string }
const columns = [{ title: '名称', dataIndex: 'name' }];
const rows: Row[] = [{ id: '1', name: 'Alpha' }, { id: '2', name: 'Beta' }];
const header = { title: '列表' };

describe('ListPage 常驻控制区吸顶', () => {
  it('默认：搜索 / 筛选 / toolbarExtra 在吸顶条内，吸在顶栏下方', () => {
    renderUI(inShell(
      <ListPage<Row> header={header} search={{ value: '', onChange() {}, placeholder: '搜索成员' }} filters={<span>筛选区</span>}
        toolbarExtra={<button>导出</button>} table={{ columns, dataSource: rows, rowKey: 'id' }} />,
    ));
    const b = bar();
    expect(b.style.position).toBe('sticky');
    expect(b.style.top).toBe(`${shellSize.topbarHeight}px`);
    expect(within(b).getByPlaceholderText('搜索成员')).toBeTruthy();
    expect(within(b).getByText('筛选区')).toBeTruthy();
    expect(within(b).getByRole('button', { name: '导出' })).toBeTruthy();
  });
  it('批量条与已选计数在吸顶条内；取消选择清空', async () => {
    renderUI(<ListPage<Row> header={header} bulkActions={(k) => <button>批准{k.length}</button>} table={{ columns, dataSource: rows, rowKey: 'id' }} />);
    // 未选中、无搜索筛选：不渲染空的吸顶条
    expect(bar()).toBeNull();
    await userEvent.click(screen.getAllByRole('checkbox')[1]!);
    const tb = within(bar()).getByRole('toolbar', { name: '批量操作' });
    expect(within(tb).getByRole('button', { name: '批准1' })).toBeTruthy();
    await userEvent.click(within(tb).getByRole('button', { name: /^取\s?消\s?选\s?择$/ }));
    expect(bar()).toBeNull();
  });
  it('桌面且表格放得下：外层不做横向滚动容器，表头 thead 接在工具条下方吸顶', async () => {
    renderUI(inShell(<ListPage<Row> header={header} search={{ value: '', onChange() {} }} table={{ columns, dataSource: rows, rowKey: 'id' }} />));
    const wrap = document.querySelector('.ant-table-wrapper')!.parentElement as HTMLElement;
    await waitFor(() => expect(wrap.style.overflowX).toBe('visible'));
    const thead = document.querySelector('thead') as HTMLElement;
    expect(thead.style.position).toBe('sticky');
    expect(Number(thead.style.zIndex)).toBe(stickyLayer.tableHeader);
    // jsdom 无布局：工具条高度为 0，表头 top = 顶栏高度
    expect(thead.style.top).toBe(`${shellSize.topbarHeight}px`);
  });
  it('表格需要横向滚动时：外层保持 overflowX: auto，表头不吸顶', async () => {
    const sw = vi.spyOn(HTMLElement.prototype, 'scrollWidth', 'get').mockReturnValue(1200);
    const cw = vi.spyOn(HTMLElement.prototype, 'clientWidth', 'get').mockReturnValue(375);
    try {
      renderUI(<ListPage<Row> header={header} table={{ columns, dataSource: rows, rowKey: 'id' }} />);
      const wrap = document.querySelector('.ant-table-wrapper')!.parentElement as HTMLElement;
      expect(wrap.style.overflowX).toBe('auto');
      expect((document.querySelector('thead') as HTMLElement).style.position).toBe('');
    } finally { sw.mockRestore(); cw.mockRestore(); }
  });
  it('窄屏：表头不吸顶（只留一层吸顶条）', async () => {
    restore = mockNarrow(true);
    renderUI(<ListPage<Row> header={header} filters={<span>筛选区</span>} table={{ columns, dataSource: rows, rowKey: 'id' }} />);
    await screen.findByRole('button', { name: /筛\s?选/ });
    expect((document.querySelector('thead') as HTMLElement).style.position).toBe('');
  });
  it('App 自带 table.sticky 或 scroll.y 时不叠加表头吸顶；tableHeader:false 关闭', async () => {
    const { unmount } = renderUI(<ListPage<Row> header={header} stickyToolbar={{ tableHeader: false }} table={{ columns, dataSource: rows, rowKey: 'id' }} />);
    await new Promise((r) => setTimeout(r, 0));
    expect((document.querySelector('thead') as HTMLElement).style.position).toBe('');
    unmount();
    renderUI(<ListPage<Row> header={header} table={{ columns, dataSource: rows, rowKey: 'id', scroll: { y: 300 } }} />);
    await new Promise((r) => setTimeout(r, 0));
    for (const th of document.querySelectorAll('thead')) expect((th as HTMLElement).style.position).toBe('');
  });
  it('App 的 table.styles.header.wrapper 优先', async () => {
    renderUI(<ListPage<Row> header={header} table={{ columns, dataSource: rows, rowKey: 'id', styles: { header: { wrapper: { top: 7 } } } }} />);
    const thead = document.querySelector('thead') as HTMLElement;
    await waitFor(() => expect(thead.style.position).toBe('sticky'));
    expect(thead.style.top).toBe('7px');
  });
  it('stickyToolbar={false}：恢复旧布局（无吸顶条，批量条在外层）', async () => {
    renderUI(<ListPage<Row> header={header} stickyToolbar={false} search={{ value: '', onChange() {}, placeholder: '搜索成员' }}
      bulkActions={() => <button>批准</button>} table={{ columns, dataSource: rows, rowKey: 'id' }} />);
    expect(bar()).toBeNull();
    expect(screen.getByPlaceholderText('搜索成员')).toBeTruthy();
    await userEvent.click(screen.getAllByRole('checkbox')[1]!);
    expect(screen.getByRole('toolbar', { name: '批量操作' })).toBeTruthy();
    expect((document.querySelector('thead') as HTMLElement).style.position).toBe('');
  });
  it('dataTable 模式同样吸顶表头', async () => {
    renderUI(<ListPage<Row> header={header} dataTable={{ settings: false }} table={{ columns, dataSource: rows, rowKey: 'id' }} />);
    const thead = await waitFor(() => { const el = document.querySelector('thead') as HTMLElement | null; expect(el).not.toBeNull(); return el!; });
    await waitFor(() => expect(thead.style.position).toBe('sticky'));
  });
});

function DialogHarness({ kind, placement }: { kind?: 'modal' | 'drawer'; placement?: 'header' | 'footer' }): ReactElement {
  const [open, setOpen] = useState(true);
  return (
    <ActionDialog open={open} title="素材详情" kind={kind} actionsPlacement={placement} onClose={() => setOpen(false)}
      actions={<><button>驳回</button><button>批准</button></>}>
      <p>很长的内容</p>
    </ActionDialog>
  );
}

describe('ActionDialog', () => {
  it('弹窗：内容区单独滚动（容器限高 + 内容 overflow:auto），头部操作吸在内容区顶部，不混入对话框名称', async () => {
    renderUI(<DialogHarness />);
    const dialog = await screen.findByRole('dialog', { name: '素材详情' });
    const group = within(dialog).getByRole('group', { name: '对话框操作' });
    expect(within(group).getByRole('button', { name: '批准' })).toBeTruthy();
    expect(group.style.position).toBe('sticky');
    expect(group.style.top).toBe('0px');
    const body = document.querySelector('.ant-modal-body') as HTMLElement;
    expect(body.style.overflowY).toBe('auto');
    expect(['0', '0px']).toContain(body.style.minHeight);
    const container = document.querySelector('.ant-modal-container') as HTMLElement;
    expect(container.style.maxHeight).toContain('100vh');
    expect(document.querySelector('.ant-modal-footer')).toBeNull();
  });
  it('弹窗 footer 放置：操作在 antd footer（内容区之外，固定）', async () => {
    renderUI(<DialogHarness placement="footer" />);
    await screen.findByRole('dialog');
    const footer = document.querySelector('.ant-modal-footer') as HTMLElement;
    expect(within(footer).getByRole('group', { name: '对话框操作' })).toBeTruthy();
    expect(within(document.querySelector('.ant-modal-body') as HTMLElement).queryByRole('group')).toBeNull();
  });
  it('抽屉：头部操作放在 extra（头部固定，内容区滚动）', async () => {
    renderUI(<DialogHarness kind="drawer" />);
    await screen.findByText('很长的内容');
    const extra = document.querySelector('.ant-drawer-extra') as HTMLElement;
    expect(within(extra).getByRole('button', { name: '驳回' })).toBeTruthy();
  });
});
