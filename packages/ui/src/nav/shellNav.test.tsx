import { useState, type ReactElement } from 'react';
import { describe, it, expect, vi, beforeEach, afterEach } from 'vitest';
import { act, fireEvent, screen, waitFor, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { House, Users } from 'lucide-react';
import { renderUI } from '../../test/render';
import { AppShell, type AppShellProps } from '../shell/AppShell';
import { CommandProvider, type ResourceSearch } from '../shell/commands';
import { CommandPaletteDialog } from '../shell/CommandPaletteDialog';
import { useCommandPalette } from '../shell/commands';
import { defineRoutes } from './defineRoutes';
import { clearRouteLabelCache } from './useRoute';
import { useUnsavedChangesGuard } from './useUnsavedChangesGuard';
import { bindShortcuts, SEQUENCE_TIMEOUT, useShortcuts, type ShortcutBinding } from './shortcuts';
import { renderHook } from '@testing-library/react';
import { ShortcutHelp } from './ShortcutHelp';
import { preloadPageNav } from '../page/navPreload';
import { useShellNavigate } from '../shell/ShellContext';

const ROUTES = defineRoutes([
  { id: 'overview', path: '/o/:org', label: '概览', icon: House, shortcut: 'g o' },
  { id: 'members', path: '/o/:org/members', label: '成员', icon: Users, parent: 'overview', group: '组织', shortcut: 'g m' },
  { id: 'member', path: '/o/:org/members/:userId', label: '成员详情', parent: 'members', shortcut: 'g u' },
]);

function shell(over: Partial<AppShellProps> = {}): { props: AppShellProps; onNavigate: ReturnType<typeof vi.fn> } {
  const onNavigate = vi.fn();
  const props: AppShellProps = {
    app: { name: 'Gate', logo: <span>L</span>, accountHref: '/account' },
    routes: ROUTES, pathname: '/o/acme', onNavigate, children: <div>content</div>, ...over,
  };
  return { props, onNavigate };
}

const key = (k: string, init: KeyboardEventInit = {}, target: Element | Document = document.body): void => {
  fireEvent.keyDown(target, { key: k, ...init });
};

beforeEach(() => { clearRouteLabelCache(); window.history.replaceState(null, '', '/'); });

describe('bindShortcuts', () => {
  let off: () => void = () => {};
  afterEach(() => { off(); vi.useRealTimers(); document.body.innerHTML = ''; });
  const setup = (): { run: ReturnType<typeof vi.fn>; help: ReturnType<typeof vi.fn> } => {
    const run = vi.fn();
    const help = vi.fn();
    const list: ShortcutBinding[] = [{ keys: 'g m', label: '成员', run }];
    off = bindShortcuts(() => list, help);
    return { run, help };
  };

  it("'g m' 序列触发；中途按错以当前键重新开始", () => {
    const { run } = setup();
    key('g'); key('m');
    expect(run).toHaveBeenCalledTimes(1);
    key('x'); key('g'); key('m');
    expect(run).toHaveBeenCalledTimes(2);
    key('m');
    expect(run).toHaveBeenCalledTimes(2);
  });

  it('序列超过 1 秒失效', () => {
    vi.useFakeTimers();
    const { run } = setup();
    key('g');
    vi.advanceTimersByTime(SEQUENCE_TIMEOUT + 1);
    key('m');
    expect(run).not.toHaveBeenCalled();
  });

  it('输入框、文本域、contenteditable、打开的对话框中不触发；带 ⌘ / Ctrl 不触发', () => {
    const { run, help } = setup();
    const input = document.createElement('input');
    const area = document.createElement('textarea');
    const rich = document.createElement('div');
    rich.setAttribute('contenteditable', 'true');
    const inner = document.createElement('span');
    rich.appendChild(inner);
    document.body.append(input, area, rich);
    for (const el of [input, area, inner]) { key('g', {}, el); key('m', {}, el); key('?', {}, el); }
    key('g', { ctrlKey: true }); key('m', { ctrlKey: true });
    const modal = document.createElement('div');
    modal.className = 'ant-modal-wrap';
    document.body.appendChild(modal);
    key('g'); key('m'); key('?');
    expect(run).not.toHaveBeenCalled();
    expect(help).not.toHaveBeenCalled();
    // 对话框关闭（antd 以 display:none 隐藏）后恢复
    modal.style.display = 'none';
    key('g'); key('m');
    expect(run).toHaveBeenCalledTimes(1);
  });

  it("'?' 打开帮助", () => {
    const { help } = setup();
    key('?', { shiftKey: true });
    expect(help).toHaveBeenCalledTimes(1);
  });
});

describe('AppShell 快捷键与帮助', () => {
  it("路由表 shortcut 跳转（参数由当前网址补全）；补不全的路由不绑定；'?' 显示帮助", async () => {
    const { props, onNavigate } = shell();
    renderUI(<AppShell {...props} />);
    await screen.findByText('content');
    await waitFor(() => { key('g'); key('m'); expect(onNavigate).toHaveBeenCalledWith('/o/acme/members'); });
    onNavigate.mockClear();
    key('g'); key('u');
    expect(onNavigate).not.toHaveBeenCalled();
    key('?', { shiftKey: true });
    const dlg = await screen.findByRole('dialog', { name: '键盘快捷键' });
    expect(within(dlg).getByText('成员')).toBeTruthy();
    expect(within(dlg).getByLabelText('g m')).toBeTruthy();
    expect(within(dlg).queryByText('成员详情')).toBeNull();
    expect(within(dlg).getByText('打开命令面板')).toBeTruthy();
    // 帮助打开时快捷键不生效
    key('g'); key('o');
    expect(onNavigate).not.toHaveBeenCalled();
  });

  it('visibleMenuKeys 同样约束快捷键', async () => {
    const { props, onNavigate } = shell({ visibleMenuKeys: ['overview'] });
    renderUI(<AppShell {...props} />);
    await screen.findByText('content');
    await waitFor(() => { key('g'); key('o'); expect(onNavigate).toHaveBeenCalledWith('/o/acme'); });
    key('g'); key('m');
    expect(onNavigate).toHaveBeenCalledTimes(1);
  });

  it('useShortcuts（不用 AppShell 时）：按 pathname 补全参数后跳转', () => {
    const navigate = vi.fn();
    const { unmount } = renderHook(() => useShortcuts(ROUTES, navigate, { pathname: '/o/beta/members' }));
    key('g'); key('o');
    expect(navigate).toHaveBeenCalledWith('/o/beta', ROUTES.byId.get('overview'));
    unmount();
    key('g'); key('m');
    expect(navigate).toHaveBeenCalledTimes(1);
  });

  it('外壳挂载后空闲时预加载 ListPage / DetailPage 的网址能力', async () => {
    const ric = vi.fn();
    (window as { requestIdleCallback?: unknown }).requestIdleCallback = ric;
    const { props } = shell();
    renderUI(<AppShell {...props} />);
    await waitFor(() => expect(ric).toHaveBeenCalledWith(preloadPageNav));
    delete (window as { requestIdleCallback?: unknown }).requestIdleCallback;
  });

  it('ShortcutHelp 可独立渲染', () => {
    renderUI(<ShortcutHelp open onClose={() => {}} items={[{ keys: 'g p', label: '项目' }]} />);
    const dlg = screen.getByRole('dialog', { name: '键盘快捷键' });
    expect(within(dlg).getByText('项目')).toBeTruthy();
    expect(within(dlg).getByText('跳转')).toBeTruthy();
  });
});

function DirtyForm({ initial = true }: { initial?: boolean }): ReactElement {
  const [dirty, setDirty] = useState(initial);
  useUnsavedChangesGuard(dirty);
  return (
    <div>
      <a href="/elsewhere" onClick={(e) => e.preventDefault()}>站内链接</a>
      <a href="#sec">锚点</a>
      <button onClick={() => setDirty(false)}>保存</button>
    </div>
  );
}

describe('useUnsavedChangesGuard', () => {
  it('外壳导航（菜单）先确认：取消不导航，确认后导航', async () => {
    const { props, onNavigate } = shell({ children: <DirtyForm /> });
    renderUI(<AppShell {...props} />);
    const nav = screen.getByRole('navigation', { name: '主导航' });
    await userEvent.click(within(nav).getByRole('link', { name: '成员' }));
    const dlg = await screen.findByRole('dialog', { name: '离开此页？' });
    expect(onNavigate).not.toHaveBeenCalled();
    await userEvent.click(within(dlg).getByRole('button', { name: /取\s*消/ }));
    await waitFor(() => expect(screen.queryByRole('dialog', { name: '离开此页？' })).toBeNull());
    expect(onNavigate).not.toHaveBeenCalled();
    await userEvent.click(within(nav).getByRole('link', { name: '成员' }));
    await userEvent.click(within(await screen.findByRole('dialog', { name: '离开此页？' })).getByRole('button', { name: /离\s*开/ }));
    await waitFor(() => expect(onNavigate).toHaveBeenCalledTimes(1));
    expect(onNavigate).toHaveBeenCalledWith('/o/acme/members');
  });

  it('useShellNavigate：页面经外壳导航同样先确认；外壳之外为 null', async () => {
    function Go(): ReactElement {
      const navigate = useShellNavigate();
      return <button onClick={() => navigate?.('/o/acme/members')}>{navigate ? '去成员' : '无外壳'}</button>;
    }
    const { props, onNavigate } = shell({ children: <><DirtyForm /><Go /></> });
    const r = renderUI(<AppShell {...props} />);
    await userEvent.click(screen.getByRole('button', { name: '去成员' }));
    await userEvent.click(within(await screen.findByRole('dialog', { name: '离开此页？' })).getByRole('button', { name: /离\s*开/ }));
    await waitFor(() => expect(onNavigate).toHaveBeenCalledWith('/o/acme/members'));
    r.unmount();
    renderUI(<Go />);
    expect(screen.getByRole('button', { name: '无外壳' })).toBeTruthy();
  });

  it('页面内站内链接：捕获点击并确认，确认后重新触发；锚点不拦截；保存（dirty=false）后不再拦截', async () => {
    const { props } = shell({ children: <DirtyForm /> });
    const clicks = vi.fn();
    renderUI(<AppShell {...props} />);
    const link = screen.getByRole('link', { name: '站内链接' });
    link.addEventListener('click', clicks);
    await userEvent.click(link);
    expect(clicks).not.toHaveBeenCalled();
    await userEvent.click(within(await screen.findByRole('dialog', { name: '离开此页？' })).getByRole('button', { name: /离\s*开/ }));
    await waitFor(() => expect(clicks).toHaveBeenCalledTimes(1));
    await userEvent.click(screen.getByRole('link', { name: '锚点' }));
    expect(screen.queryByRole('dialog', { name: '离开此页？' })).toBeNull();
    await userEvent.click(screen.getByRole('button', { name: /保\s*存/ }));
    await userEvent.click(link);
    expect(clicks).toHaveBeenCalledTimes(2);
    expect(screen.queryByRole('dialog', { name: '离开此页？' })).toBeNull();
  });

  it('beforeunload：dirty 时阻止，否则放行', () => {
    const fire = (): boolean => { const e = new Event('beforeunload', { cancelable: true }); window.dispatchEvent(e); return e.defaultPrevented; };
    const { unmount } = renderUI(<DirtyForm />);
    expect(fire()).toBe(true);
    fireEvent.click(screen.getByRole('button', { name: /保\s*存/ }));
    expect(fire()).toBe(false);
    unmount();
  });

  it('外壳之外退回 window.confirm', async () => {
    const confirm = vi.spyOn(window, 'confirm').mockReturnValue(false);
    renderUI(<DirtyForm />);
    const clicks = vi.fn();
    const link = screen.getByRole('link', { name: '站内链接' });
    link.addEventListener('click', clicks);
    await userEvent.click(link);
    expect(confirm).toHaveBeenCalledWith('有未保存的更改，离开后将丢失。');
    expect(clicks).not.toHaveBeenCalled();
    confirm.mockReturnValue(true);
    await userEvent.click(link);
    await waitFor(() => expect(clicks).toHaveBeenCalledTimes(1));
    confirm.mockRestore();
  });
});

function Palette({ search, onNavigate }: { search: ResourceSearch; onNavigate: (h: string) => void }): ReactElement {
  function Opener(): ReactElement {
    const { setOpen } = useCommandPalette();
    return <button onClick={() => setOpen(true)}>open</button>;
  }
  return <CommandProvider><Opener /><CommandPaletteDialog search={search} onNavigate={onNavigate} /></CommandProvider>;
}

describe('⌘K 资源搜索', () => {
  afterEach(() => { vi.useRealTimers(); });

  it('防抖 200ms；过期请求被中止且结果丢弃；结果分组显示，选中后导航', async () => {
    vi.useFakeTimers({ shouldAdvanceTime: true });
    const calls: { q: string; signal: AbortSignal; resolve: (v: Awaited<ReturnType<ResourceSearch>>) => void }[] = [];
    const search: ResourceSearch = (q, signal) => new Promise((resolve) => { calls.push({ q, signal, resolve }); });
    const onNavigate = vi.fn();
    renderUI(<Palette search={search} onNavigate={onNavigate} />);
    fireEvent.click(screen.getByRole('button', { name: 'open' }));
    const input = await screen.findByRole('combobox');
    fireEvent.change(input, { target: { value: 'a' } });
    fireEvent.change(input, { target: { value: 'al' } });
    await act(async () => { vi.advanceTimersByTime(150); });
    expect(calls).toHaveLength(0);
    await act(async () => { vi.advanceTimersByTime(60); });
    expect(calls.map((c) => c.q)).toEqual(['al']);
    // 第一个请求未返回时继续输入：旧请求中止，结果即使返回也丢弃
    fireEvent.change(input, { target: { value: 'ali' } });
    expect(calls[0]!.signal.aborted).toBe(true);
    await act(async () => { vi.advanceTimersByTime(210); });
    expect(calls.map((c) => c.q)).toEqual(['al', 'ali']);
    await act(async () => { calls[0]!.resolve([{ group: '成员', items: [{ id: 'old', label: '过期结果', href: '/old' }] }]); });
    expect(screen.queryByText('过期结果')).toBeNull();
    expect(screen.getByText('搜索中…')).toBeTruthy();
    await act(async () => {
      calls[1]!.resolve([
        { group: '成员', items: [{ id: 'u1', label: 'Alice', href: '/o/acme/members/u1' }] },
        { group: '应用', items: [{ id: 'a1', label: 'Alibi', href: '/o/acme/apps/a1' }] },
      ]);
    });
    const list = screen.getByRole('listbox');
    expect(within(list).getAllByRole('option').map((o) => o.textContent)).toEqual(['Alice', 'Alibi']);
    expect(within(list).getByText('成员')).toBeTruthy();
    expect(within(list).getByText('应用')).toBeTruthy();
    fireEvent.click(within(list).getByText('Alibi'));
    expect(onNavigate).toHaveBeenCalledWith('/o/acme/apps/a1');
  });

  it('新结果到达前保留上一批结果（aria-busy），到达后替换；清空查询时清除', async () => {
    vi.useFakeTimers({ shouldAdvanceTime: true });
    const pending: ((v: Awaited<ReturnType<ResourceSearch>>) => void)[] = [];
    const search: ResourceSearch = () => new Promise((resolve) => { pending.push(resolve); });
    renderUI(<Palette search={search} onNavigate={() => {}} />);
    fireEvent.click(screen.getByRole('button', { name: 'open' }));
    const input = await screen.findByRole('combobox');
    fireEvent.change(input, { target: { value: 'al' } });
    await act(async () => { vi.advanceTimersByTime(210); });
    await act(async () => { pending[0]!([{ group: '成员', items: [{ id: 'u1', label: 'Alice', href: '/a' }] }]); });
    const list = screen.getByRole('listbox');
    expect(list.getAttribute('aria-busy')).toBe('false');
    fireEvent.change(input, { target: { value: 'ali' } });
    expect(within(list).getByText('Alice')).toBeTruthy();
    expect(list.getAttribute('aria-busy')).toBe('true');
    await act(async () => { vi.advanceTimersByTime(210); });
    expect(within(list).getByText('Alice')).toBeTruthy();
    await act(async () => { pending[1]!([{ group: '成员', items: [{ id: 'u2', label: 'Alina', href: '/b' }] }]); });
    expect(within(list).queryByText('Alice')).toBeNull();
    expect(within(list).getByText('Alina')).toBeTruthy();
    expect(list.getAttribute('aria-busy')).toBe('false');
    fireEvent.change(input, { target: { value: '' } });
    expect(within(list).queryByText('Alina')).toBeNull();
  });

  it('清空查询不发请求；请求失败不显示结果', async () => {
    vi.useFakeTimers({ shouldAdvanceTime: true });
    const search = vi.fn<ResourceSearch>(async () => { throw new Error('boom'); });
    renderUI(<Palette search={search} onNavigate={() => {}} />);
    fireEvent.click(screen.getByRole('button', { name: 'open' }));
    const input = await screen.findByRole('combobox');
    fireEvent.change(input, { target: { value: '  ' } });
    await act(async () => { vi.advanceTimersByTime(300); });
    expect(search).not.toHaveBeenCalled();
    fireEvent.change(input, { target: { value: 'zz' } });
    await act(async () => { vi.advanceTimersByTime(300); });
    expect(search).toHaveBeenCalledTimes(1);
    await waitFor(() => expect(screen.getByText('没有匹配的命令')).toBeTruthy());
  });

  it('AppShell search prop 接到命令面板，结果经外壳导航', async () => {
    const search: ResourceSearch = async () => [{ group: '成员', items: [{ id: 'u1', label: 'Zed Chen', href: '/o/acme/members/u1' }] }];
    const { props, onNavigate } = shell({ search });
    renderUI(<AppShell {...props} />);
    await screen.findByText('content');
    fireEvent.keyDown(window, { key: 'k', metaKey: true });
    const input = await screen.findByRole('combobox');
    fireEvent.change(input, { target: { value: 'zed' } });
    fireEvent.click(await screen.findByText('Zed Chen', {}, { timeout: 2000 }));
    expect(onNavigate).toHaveBeenCalledWith('/o/acme/members/u1');
  });
});
