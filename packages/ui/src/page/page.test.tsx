import { useState, type ReactElement } from 'react';
import { describe, it, expect, vi, afterEach } from 'vitest';
import { fireEvent, screen, waitFor, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { Bell, Shield } from 'lucide-react';
import { renderUI } from '../../test/render';
import { PageHeader } from './PageHeader';
import { ListPage } from './ListPage';
import { DetailPage } from './DetailPage';
import { SettingsLayout } from './SettingsLayout';
import { FormSection } from './FormSection';
import { DangerZone } from './DangerZone';

/** 模拟 matchMedia：仅窄屏查询返回 narrow */
function mockNarrow(narrow: boolean): () => void {
  const orig = window.matchMedia;
  window.matchMedia = ((q: string) => ({
    matches: q.includes('max-width: 767px') ? narrow : false, media: q, onchange: null,
    addEventListener() {}, removeEventListener() {}, addListener() {}, removeListener() {}, dispatchEvent: () => false,
  })) as unknown as typeof window.matchMedia;
  return () => { window.matchMedia = orig; };
}

/** renderUI 的 rerender 不带 Provider，用内部状态切换第二组 props */
function Switch({ children }: { children: (flag: boolean) => ReactElement }): ReactElement {
  const [flag, setFlag] = useState(false);
  return <><button onClick={() => setFlag(true)}>switch</button>{children(flag)}</>;
}

/** 修饰键点击：返回组件是否放行（未 preventDefault），并在 document 层拦下默认行为，避免 jsdom 报未实现导航 */
function modifiedClickPassesThrough(el: Element, init: MouseEventInit): boolean {
  let passed = false;
  const h = (e: Event): void => { passed = !e.defaultPrevented; e.preventDefault(); };
  document.addEventListener('click', h);
  fireEvent.click(el, init);
  document.removeEventListener('click', h);
  return passed;
}

let restore: (() => void) | null = null;
afterEach(() => { restore?.(); restore = null; });

describe('PageHeader', () => {
  it('页内面包屑与外壳顶栏面包屑的导航地标名称不同', () => {
    renderUI(<><nav aria-label="面包屑" /><PageHeader title="t" breadcrumbs={[{ label: 'a', path: '/a' }, { label: 'b' }]} /></>);
    const names = screen.getAllByRole('navigation').map((n) => n.getAttribute('aria-label'));
    expect(names).toEqual(['面包屑', '页面路径']);
  });
  it('渲染标题、描述、操作与面包屑；普通点击走 onNavigate，修饰键放行', async () => {
    const onNavigate = vi.fn();
    renderUI(
      <PageHeader
        title="成员" description="管理成员" actions={<button>邀请</button>}
        breadcrumbs={[{ label: '设置', path: '/settings' }, { label: '成员' }]} onNavigate={onNavigate}
      />,
    );
    expect(screen.getByRole('heading', { level: 1, name: '成员' })).toBeTruthy();
    expect(screen.getByText('管理成员')).toBeTruthy();
    expect(screen.getByRole('button', { name: '邀请' })).toBeTruthy();
    const link = screen.getByRole('link', { name: '设置' });
    expect(link.getAttribute('href')).toBe('/settings');
    expect(modifiedClickPassesThrough(link, { ctrlKey: true })).toBe(true);
    expect(onNavigate).not.toHaveBeenCalled();
    // 普通点击：默认行为被阻止（客户端导航），只触发 onNavigate
    expect(modifiedClickPassesThrough(link, {})).toBe(false);
    expect(onNavigate).toHaveBeenCalledWith('/settings');
    // 最后一项不是链接
    expect(screen.queryByRole('link', { name: '成员' })).toBeNull();
  });
});

interface Row { id: string; name: string }
const columns = [{ title: '名称', dataIndex: 'name' }];
const rows: Row[] = [{ id: '1', name: 'Alpha' }, { id: '2', name: 'Beta' }];
const header = { title: '列表' };

describe('ListPage', () => {
  it('表格区域使用等宽数字（tabular-nums，数字列对齐）', () => {
    renderUI(<ListPage<Row> header={header} table={{ columns, dataSource: rows, rowKey: 'id' }} />);
    const wrap = screen.getByRole('table').closest('.ant-table-wrapper')!.parentElement as HTMLElement;
    expect(wrap.style.fontVariantNumeric).toBe('tabular-nums');
  });
  it('loading 为对象（spinning）时同样显示骨架', () => {
    const { container } = renderUI(<ListPage<Row> header={header} table={{ columns, dataSource: [], rowKey: 'id', loading: { spinning: true } }} />);
    expect(container.querySelector('.ant-skeleton')).not.toBeNull();
    expect(screen.queryByText('暂无数据')).toBeNull();
  });
  it('出错优先于旧数据：不显示表格；工具栏（搜索/筛选）保留，批量栏隐藏', async () => {
    renderUI(<ListPage<Row> header={header} filters={<span>筛选区</span>} search={{ value: '', onChange() {}, placeholder: '搜索成员' }} bulkActions={() => <span>批量</span>} table={{ columns, dataSource: rows, rowKey: 'id' }} error={new Error('x')} />);
    expect(screen.queryByRole('table')).toBeNull();
    expect(screen.getByText('筛选区')).toBeTruthy();
    expect(screen.getByPlaceholderText('搜索成员')).toBeTruthy();
    expect(screen.queryByRole('toolbar')).toBeNull();
  });
  it('出错时已选中的批量栏被隐藏', async () => {
    renderUI(<Switch>{(f) => <ListPage<Row> header={header} bulkActions={() => <span>批量</span>} error={f ? new Error('x') : undefined} table={{ columns, dataSource: rows, rowKey: 'id' }} />}</Switch>);
    await userEvent.click(screen.getAllByRole('checkbox')[1]!);
    expect(screen.getByRole('toolbar', { name: '批量操作' })).toBeTruthy();
    await userEvent.click(screen.getByRole('button', { name: 'switch' }));
    expect(screen.queryByRole('toolbar')).toBeNull();
  });
  it('服务端分页：dataSource 为空但 total > 0（翻过头）时保留表格与分页，不显示 EmptyState', () => {
    renderUI(<ListPage<Row> header={header} table={{ columns, dataSource: [], rowKey: 'id', pagination: { total: 20, current: 3, pageSize: 10 } }} />);
    expect(screen.getByRole('table')).toBeTruthy();
    expect(screen.queryByText('暂无数据')).toBeNull();
    expect(document.querySelector('.ant-pagination')).not.toBeNull();
  });
  it('批量栏：已选数量在 aria-live=polite 区域', async () => {
    renderUI(<ListPage<Row> header={header} bulkActions={() => null} table={{ columns, dataSource: rows, rowKey: 'id' }} />);
    await userEvent.click(screen.getAllByRole('checkbox')[1]!);
    expect(screen.getByText('已选择 1 项').getAttribute('aria-live')).toBe('polite');
  });
  it('选中项在数据中仍存在时保留；换成内联新数组（key 不变）不丢选择', async () => {
    renderUI(<Switch>{(f) => <ListPage<Row> header={header} bulkActions={(k) => <span>n={k.length}</span>} table={{ columns, dataSource: f ? rows.map((r) => ({ ...r })) : rows, rowKey: 'id' }} />}</Switch>);
    await userEvent.click(screen.getAllByRole('checkbox')[1]!);
    await userEvent.click(screen.getByRole('button', { name: 'switch' }));
    expect(screen.getByText('n=1')).toBeTruthy();
  });
  it('客户端分页：翻页后跨页选择仍保留', async () => {
    renderUI(<ListPage<Row> header={header} bulkActions={(k) => <span>n={k.length}</span>} table={{ columns, dataSource: rows, rowKey: 'id', pagination: { pageSize: 1 } }} />);
    await userEvent.click(screen.getAllByRole('checkbox')[1]!);
    expect(screen.getByText('n=1')).toBeTruthy();
    await userEvent.click(screen.getByTitle('2'));
    expect(screen.getByText('Beta')).toBeTruthy();
    expect(screen.getByText('n=1')).toBeTruthy();
  });
  it('服务端分页：换页后 dataSource 换成另一批数据，页外 key 被清掉', async () => {
    renderUI(<Switch>{(f) => <ListPage<Row> header={header} bulkActions={(k) => <span>n={k.length}</span>} table={{ columns, dataSource: f ? [{ id: '9', name: 'Zed' }] : rows, rowKey: 'id' }} />}</Switch>);
    await userEvent.click(screen.getAllByRole('checkbox')[1]!);
    await userEvent.click(screen.getByRole('button', { name: 'switch' }));
    expect(screen.queryByRole('toolbar')).toBeNull();
  });
  it('加载中：显示骨架而非表格', () => {
    const { container } = renderUI(<ListPage<Row> header={header} table={{ columns, dataSource: [], rowKey: 'id', loading: true }} />);
    expect(container.querySelector('.ant-skeleton')).not.toBeNull();
    expect(screen.queryByRole('table')).toBeNull();
    expect(screen.queryByText('暂无数据')).toBeNull();
  });
  it('出错：ErrorState，有 onRetry 才显示重试', async () => {
    const onRetry = vi.fn();
    renderUI(<Switch>{(f) => <ListPage<Row> header={header} table={{ columns, dataSource: [], rowKey: 'id' }} error={new Error('x')} onRetry={f ? undefined : onRetry} />}</Switch>);
    await userEvent.click(screen.getByRole('button', { name: /^重\s?试$/ }));
    expect(onRetry).toHaveBeenCalledTimes(1);
    expect(screen.queryByRole('table')).toBeNull();
    await userEvent.click(screen.getByRole('button', { name: 'switch' }));
    expect(screen.queryByRole('button', { name: /^重\s?试$/ })).toBeNull();
  });
  it('空：dataSource 为空且不在加载时显示 EmptyState，可自定义文案与操作', () => {
    renderUI(<ListPage<Row> header={header} table={{ columns, dataSource: [], rowKey: 'id' }} empty={{ title: '还没有成员', action: <button>添加</button> }} />);
    expect(screen.getByText('还没有成员')).toBeTruthy();
    expect(screen.getByRole('button', { name: '添加' })).toBeTruthy();
    expect(screen.queryByRole('table')).toBeNull();
  });
  it('空：默认文案', () => {
    renderUI(<ListPage<Row> header={header} table={{ columns, dataSource: [], rowKey: 'id' }} />);
    expect(screen.getByText('暂无数据')).toBeTruthy();
  });
  it('有数据：渲染表格；有数据且 loading 时仍显示表格', () => {
    renderUI(<ListPage<Row> header={header} table={{ columns, dataSource: rows, rowKey: 'id' }} />);
    expect(screen.getByText('Alpha')).toBeTruthy();
    expect(screen.getByRole('table')).toBeTruthy();
  });
  it('表格包在横向滚动容器内（窄屏不撑出页面），不强加 scroll.x（避免 antd 测量行里出现可聚焦的隐藏复选框）', () => {
    // 窄屏表头不吸顶，外层始终是横向滚动容器（桌面端放得下时改为 visible，见 StickyToolbar.test.tsx）
    restore = mockNarrow(true);
    const { container } = renderUI(<ListPage<Row> header={header} bulkActions={() => null} table={{ columns, dataSource: rows, rowKey: 'id' }} />);
    const table = container.querySelector('.ant-table-wrapper') as HTMLElement;
    expect((table.parentElement as HTMLElement).style.overflowX).toBe('auto');
    expect(container.querySelector('.ant-table-measure-row')).toBeNull();
  });
  it('搜索受控，筛选栏渲染', async () => {
    const onChange = vi.fn();
    renderUI(<ListPage<Row> header={header} filters={<span>筛选区</span>} search={{ value: 'ab', onChange, placeholder: '搜索成员' }} table={{ columns, dataSource: rows, rowKey: 'id' }} />);
    expect(screen.getByText('筛选区')).toBeTruthy();
    const input = screen.getByPlaceholderText('搜索成员');
    expect((input as HTMLInputElement).value).toBe('ab');
    await userEvent.type(input, 'c');
    expect(onChange).toHaveBeenLastCalledWith('abc');
    expect((input as HTMLInputElement).value).toBe('ab');
  });
  it('bulkActions：未选中不显示批量栏，选择行后显示并带上 keys，可取消选择', async () => {
    const bulk = vi.fn((keys: React.Key[]) => <button>批量删除{keys.length}</button>);
    renderUI(<ListPage<Row> header={header} bulkActions={bulk} table={{ columns, dataSource: rows, rowKey: 'id' }} />);
    expect(screen.queryByText(/已选择/)).toBeNull();
    const boxes = screen.getAllByRole('checkbox');
    await userEvent.click(boxes[1]!);
    expect(screen.getByText('已选择 1 项')).toBeTruthy();
    expect(bulk).toHaveBeenLastCalledWith(['1']);
    expect(screen.getByRole('button', { name: '批量删除1' })).toBeTruthy();
    await userEvent.click(screen.getByRole('button', { name: /^取\s?消\s?选\s?择$/ }));
    expect(screen.queryByText(/已选择/)).toBeNull();
  });
  it('未传 bulkActions 时不开启行选择', () => {
    renderUI(<ListPage<Row> header={header} table={{ columns, dataSource: rows, rowKey: 'id' }} />);
    expect(screen.queryAllByRole('checkbox')).toHaveLength(0);
  });
  it('数据变化后清掉已不存在的选中项', async () => {
    const bulk = (keys: React.Key[]): React.ReactNode => <span>n={keys.length}</span>;
    renderUI(<Switch>{(f) => <ListPage<Row> header={header} bulkActions={bulk} table={{ columns, dataSource: f ? [rows[1]!] : rows, rowKey: 'id' }} />}</Switch>);
    await userEvent.click(screen.getAllByRole('checkbox')[1]!);
    expect(screen.getByText('n=1')).toBeTruthy();
    await userEvent.click(screen.getByRole('button', { name: 'switch' }));
    expect(screen.queryByText(/已选择/)).toBeNull();
  });
});

describe('DetailPage', () => {
  const tabs = [{ key: 'a', label: '概览', children: <div>概览内容</div> }, { key: 'b', label: '日志', children: <div>日志内容</div> }];
  it('头部元信息 + 标签切换（非受控）', async () => {
    renderUI(<DetailPage header={{ title: '详情' }} meta={[{ label: '创建者', value: 'Alice' }]} tabs={tabs} />);
    expect(screen.getByText('创建者')).toBeTruthy();
    expect(screen.getByText('Alice')).toBeTruthy();
    expect(screen.getByText('概览内容')).toBeTruthy();
    await userEvent.click(screen.getByRole('tab', { name: '日志' }));
    expect(await screen.findByText('日志内容')).toBeTruthy();
  });
  it('受控：activeKey 决定当前标签，切换回调 onTabChange', async () => {
    const onTabChange = vi.fn();
    renderUI(<DetailPage header={{ title: '详情' }} tabs={tabs} activeKey="b" onTabChange={onTabChange} />);
    expect(screen.getByRole('tab', { name: '日志', selected: true })).toBeTruthy();
    await userEvent.click(screen.getByRole('tab', { name: '概览' }));
    expect(onTabChange).toHaveBeenCalledWith('a');
    expect(screen.getByRole('tab', { name: '日志', selected: true })).toBeTruthy();
  });
});

describe('SettingsLayout', () => {
  const nav = [
    { key: 'profile', label: '资料', icon: Shield, path: '/settings/profile' },
    { key: 'notify', label: '通知', icon: Bell, path: '/settings/notify' },
  ];
  it('桌面：子导航为真实链接，当前项 aria-current，普通点击 onNavigate、修饰键放行', async () => {
    const onNavigate = vi.fn();
    renderUI(<SettingsLayout title="设置" nav={nav} activeKey="notify" onNavigate={onNavigate}><div>正文</div></SettingsLayout>);
    expect(screen.getByRole('heading', { level: 1, name: '设置' })).toBeTruthy();
    const sub = screen.getByRole('navigation', { name: '设置导航' });
    expect(within(sub).getByRole('link', { name: '通知' }).getAttribute('aria-current')).toBe('page');
    const profile = within(sub).getByRole('link', { name: '资料' });
    expect(profile.getAttribute('href')).toBe('/settings/profile');
    expect(profile.hasAttribute('aria-current')).toBe(false);
    expect(modifiedClickPassesThrough(profile, { metaKey: true })).toBe(true);
    expect(onNavigate).not.toHaveBeenCalled();
    expect(modifiedClickPassesThrough(profile, {})).toBe(false);
    expect(onNavigate).toHaveBeenCalledWith('/settings/profile');
    expect(screen.getByText('正文')).toBeTruthy();
  });
  it('窄屏：子导航变为顶部 Select，选择后 onNavigate', async () => {
    restore = mockNarrow(true);
    const onNavigate = vi.fn();
    renderUI(<SettingsLayout title="设置" nav={nav} activeKey="profile" onNavigate={onNavigate}><div>正文</div></SettingsLayout>);
    const select = await screen.findByRole('combobox', { name: '设置导航' });
    expect(screen.queryByRole('navigation', { name: '设置导航' })).toBeNull();
    await userEvent.click(select);
    await userEvent.click(await screen.findByTitle('通知'));
    expect(onNavigate).toHaveBeenCalledWith('/settings/notify');
  });
});

describe('SettingsLayout 占位', () => {
  it('窄屏且 activeKey 不在 nav 中：显示占位而不是原始 key', async () => {
    restore = mockNarrow(true);
    renderUI(<SettingsLayout title="设置" nav={[{ key: 'profile', label: '资料', icon: Shield, path: '/p' }]} activeKey="ghost" onNavigate={() => {}}><div /></SettingsLayout>);
    await screen.findByRole('combobox', { name: '设置导航' });
    expect(screen.getByText('选择设置项')).toBeTruthy();
    expect(screen.queryByText('ghost')).toBeNull();
  });
});

describe('DetailPage meta key', () => {
  it('label 为 ReactNode 的元信息也能渲染（稳定 key，无 key 警告）', () => {
    renderUI(<DetailPage header={{ title: 't' }} meta={[{ label: <b>甲</b>, value: 'x' }, { label: '乙', value: 'y' }]} tabs={[{ key: 'a', label: 'A', children: null }]} />);
    expect(screen.getByText('甲')).toBeTruthy();
  });
});

describe('FormSection', () => {
  it('标题、说明、内容与页脚', () => {
    renderUI(<FormSection title="基本信息" description="对外展示" footer={<button>提交</button>}><input aria-label="名称" /></FormSection>);
    expect(screen.getByRole('heading', { name: '基本信息' })).toBeTruthy();
    expect(screen.getByText('对外展示')).toBeTruthy();
    expect(screen.getByLabelText('名称')).toBeTruthy();
    expect(screen.getByRole('button', { name: '提交' })).toBeTruthy();
  });
  it('无说明与页脚时不渲染多余节点', () => {
    const { container } = renderUI(<FormSection title="T"><i /></FormSection>);
    expect(container.querySelector('footer')).toBeNull();
  });
});

describe('DangerZone', () => {
  it('点击后弹出确认；requireTyping 未输入时不可确认，输入后调用 onConfirm 并关闭', async () => {
    const onConfirm = vi.fn(async () => {});
    renderUI(<DangerZone items={[{ key: 'del', title: '删除组织', description: '不可恢复', actionText: '删除', requireTyping: 'Acme', onConfirm }]} />);
    expect(screen.getByText('危险操作')).toBeTruthy();
    expect(screen.getByText('删除组织')).toBeTruthy();
    await userEvent.click(screen.getByRole('button', { name: /^删\s?除$/ }));
    const dialog = await screen.findByRole('dialog');
    const ok = within(dialog).getByRole('button', { name: /^删\s?除$/ });
    expect((ok as HTMLButtonElement).disabled).toBe(true);
    await userEvent.type(within(dialog).getByPlaceholderText('输入 Acme'), 'Acme');
    expect((ok as HTMLButtonElement).disabled).toBe(false);
    await userEvent.click(ok);
    await waitFor(() => expect(onConfirm).toHaveBeenCalledTimes(1));
    await waitFor(() => expect(screen.queryByRole('dialog')).toBeNull());
  });
  it('onConfirm 拒绝：错误显示在弹窗内并保持打开', async () => {
    const onConfirm = vi.fn(async () => { throw new Error('服务异常'); });
    renderUI(<DangerZone items={[{ key: 'k', title: '转让', description: 'd', actionText: '转让所有权', onConfirm }]} />);
    await userEvent.click(screen.getByRole('button', { name: '转让所有权' }));
    const dialog = await screen.findByRole('dialog');
    await userEvent.click(within(dialog).getByRole('button', { name: '转让所有权' }));
    expect(await within(dialog).findByText('服务异常')).toBeTruthy();
    expect(screen.getByRole('dialog')).toBeTruthy();
  });
  it('onConfirm 返回 false（如重新验证被取消）：静默保持打开，不显示错误，可再次确认', async () => {
    const onConfirm = vi.fn<() => Promise<void | false>>().mockResolvedValueOnce(false).mockResolvedValueOnce(undefined);
    renderUI(<DangerZone items={[{ key: 'k', title: '转让', description: 'd', actionText: '转让所有权', onConfirm }]} />);
    await userEvent.click(screen.getByRole('button', { name: '转让所有权' }));
    const dialog = await screen.findByRole('dialog');
    await userEvent.click(within(dialog).getByRole('button', { name: '转让所有权' }));
    await waitFor(() => expect(onConfirm).toHaveBeenCalledTimes(1));
    expect(screen.getByRole('dialog')).toBeTruthy();
    expect(within(dialog).queryByRole('alert')).toBeNull();
    expect(within(dialog).queryByText('操作失败')).toBeNull();
    await userEvent.click(within(dialog).getByRole('button', { name: '转让所有权' }));
    await waitFor(() => expect(screen.queryByRole('dialog')).toBeNull());
  });
  it('取消关闭对话框且不调用 onConfirm', async () => {
    const onConfirm = vi.fn(async () => {});
    renderUI(<DangerZone items={[{ key: 'k', title: 't', description: 'd', actionText: '转让所有权', onConfirm }]} />);
    await userEvent.click(screen.getByRole('button', { name: '转让所有权' }));
    await userEvent.click(within(await screen.findByRole('dialog')).getByRole('button', { name: /^取\s?消$/ }));
    await waitFor(() => expect(screen.queryByRole('dialog')).toBeNull());
    expect(onConfirm).not.toHaveBeenCalled();
  });
  it('取消后关闭动画期间弹窗标题保持（不闪成空）', async () => {
    renderUI(<DangerZone items={[{ key: 'k', title: '删除组织X', description: 'd', actionText: '转让所有权', onConfirm: async () => {} }]} />);
    await userEvent.click(screen.getByRole('button', { name: '转让所有权' }));
    const dialog = await screen.findByRole('dialog');
    await userEvent.click(within(dialog).getByRole('button', { name: /^取\s?消$/ }));
    // 关闭后立即（动画尚未结束）弹窗内仍能读到标题
    expect(within(dialog).getAllByText('删除组织X').length).toBeGreaterThan(0);
  });
});

describe('ListPage + dataTable', () => {
  const rows = [{ id: '1', name: 'Alice', email: 'alice@example.com' }];
  const columns = [{ key: 'name', title: 'Name', dataIndex: 'name' }, { key: 'email', title: 'Email', dataIndex: 'email' }];
  afterEach(() => localStorage.clear());

  it('不传 dataTable：没有列设置按钮和拖拽手柄（与 0.5.0 一致）', () => {
    renderUI(<ListPage header={{ title: 'Users' }} table={{ rowKey: 'id', columns, dataSource: rows, pagination: false }} />);
    expect(screen.queryByRole('button', { name: '列设置' })).toBeNull();
    expect(screen.queryByRole('separator')).toBeNull();
  });

  it('传 dataTable：出现列设置与拖拽手柄，偏好写入 tableId', async () => {
    const user = userEvent.setup();
    renderUI(<ListPage header={{ title: 'Users' }} dataTable={{ tableId: 'users' }} table={{ rowKey: 'id', columns, dataSource: rows, pagination: false }} />);
    // DataTable 按需加载：先等列设置按钮出现
    await user.click(await screen.findByRole('button', { name: '列设置' }));
    expect(screen.getAllByRole('separator')).toHaveLength(2);
    await user.click(screen.getByRole('checkbox', { name: 'Email' }));
    expect(JSON.parse(localStorage.getItem('glint.table.users')!).visible).toEqual({ email: false });
  });

  it('dataTable 的列可带 hideable / defaultHidden（类型可用，hideable:false 的复选框禁用）', async () => {
    const user = userEvent.setup();
    renderUI(
      <ListPage header={{ title: 'Users' }} dataTable={{}} table={{
        rowKey: 'id', dataSource: rows, pagination: false,
        columns: [{ key: 'name', title: 'Name', dataIndex: 'name', hideable: false }, { key: 'email', title: 'Email', dataIndex: 'email', defaultHidden: true }],
      }} />,
    );
    await user.click(await screen.findByRole('button', { name: '列设置' }));
    expect((screen.getByRole('checkbox', { name: 'Name' }) as HTMLInputElement).disabled).toBe(true);
    expect((screen.getByRole('checkbox', { name: 'Email' }) as HTMLInputElement).checked).toBe(false);
  });

  it('传 dataTable 且有 bulkActions：行选择仍然有效', async () => {
    const user = userEvent.setup();
    renderUI(<ListPage header={{ title: 'Users' }} dataTable={{}} bulkActions={(k) => <span>sel:{k.length}</span>}
      table={{ rowKey: 'id', columns, dataSource: rows, pagination: false }} />);
    await screen.findByRole('button', { name: '列设置' });
    await user.click(screen.getAllByRole('checkbox')[1]);
    expect(screen.getByText('sel:1')).toBeTruthy();
  });
});
