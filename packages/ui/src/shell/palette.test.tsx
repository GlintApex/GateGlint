import { describe, it, expect, vi } from 'vitest';
import { useState } from 'react';
import { fireEvent, screen, waitFor } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { Boxes, House, Shield } from 'lucide-react';
import { DEFAULT_ME, renderUI } from '../../test/render';
import { OrgScopeProvider, useOrgScope } from '../scope/OrgScope';
import { AppShell, type ShellMenuItem } from './AppShell';
import { CommandProvider, useRegisterCommands, type Command } from './commands';
import { CommandPalette } from './CommandPalette';

const MENU: ShellMenuItem[] = [
  { key: 'home', path: '/', label: '首页', icon: House },
  { key: 'admin', path: '/admin', label: '管理', icon: Shield },
  { key: 'rep', path: '/reports', label: 'Reports', icon: Boxes },
];

function Cur(): ReturnType<typeof Object> { const { current } = useOrgScope(); return <span data-testid="cur">{current?.name}</span>; }

function Harness({ cmds }: { cmds: Command[] }) {
  return (
    <CommandProvider>
      <button>before</button>
      <Reg cmds={cmds} />
      <CommandPalette />
    </CommandProvider>
  );
}
function Reg({ cmds }: { cmds: Command[] }) { useRegisterCommands(cmds, [cmds]); return null; }

const open = (): void => { fireEvent.keyDown(window, { key: 'k', metaKey: true }); };
const dialog = async () => screen.findByRole('combobox');

describe('CommandPalette', () => {
  it('⌘K / Ctrl+K 打开，Esc 关闭，焦点回到之前的元素', async () => {
    renderUI(<Harness cmds={[]} />);
    const before = screen.getByText('before');
    before.focus();
    open();
    expect(await dialog()).toBeTruthy();
    fireEvent.keyDown(screen.getByRole('combobox'), { key: 'Escape' });
    await waitFor(() => expect(screen.queryByRole('combobox')).toBeNull());
    expect(document.activeElement).toBe(before);
    fireEvent.keyDown(window, { key: 'K', ctrlKey: true });
    expect(await dialog()).toBeTruthy();
  });

  it('在 INPUT / TEXTAREA 内也能 ⌘K 打开；再按一次关闭（切换）', async () => {
    renderUI(<><input aria-label="x" /><textarea aria-label="ta" /><Harness cmds={[]} /></>);
    const input = screen.getByLabelText('x');
    input.focus();
    fireEvent.keyDown(input, { key: 'k', metaKey: true });
    expect(await dialog()).toBeTruthy();
    fireEvent.keyDown(screen.getByRole('combobox'), { key: 'k', ctrlKey: true });
    await waitFor(() => expect(screen.queryByRole('combobox')).toBeNull());
    expect(document.activeElement).toBe(input);
    const ta = screen.getByLabelText('ta');
    ta.focus();
    fireEvent.keyDown(ta, { key: 'k', ctrlKey: true });
    expect(await dialog()).toBeTruthy();
  });

  it('contenteditable 内不触发 ⌘K（富文本里 Ctrl+K 是插入链接）', async () => {
    renderUI(<><div contentEditable suppressContentEditableWarning data-testid="rt">x</div><Harness cmds={[]} /></>);
    fireEvent.keyDown(screen.getByTestId('rt'), { key: 'k', ctrlKey: true });
    expect(screen.queryByRole('combobox')).toBeNull();
  });

  it('子串过滤（不区分大小写，含 keywords），无匹配显示空提示', async () => {
    const run = vi.fn();
    renderUI(<Harness cmds={[{ id: 'a', label: '导出数据', keywords: ['Download'], run }, { id: 'b', label: 'Billing', run }]} />);
    open();
    const input = await dialog();
    await userEvent.type(input, 'DOWN');
    expect(screen.getAllByRole('option')).toHaveLength(1);
    expect(screen.getByRole('option', { name: /导出数据/ })).toBeTruthy();
    await userEvent.clear(input);
    await userEvent.type(input, '导出');
    expect(screen.getAllByRole('option')).toHaveLength(1);
    await userEvent.clear(input);
    await userEvent.type(input, 'bill');
    expect(screen.getByRole('option', { name: /Billing/ })).toBeTruthy();
    await userEvent.clear(input);
    await userEvent.type(input, 'zzz');
    expect(screen.queryAllByRole('option')).toHaveLength(0);
    expect(screen.getByText('没有匹配的命令')).toBeTruthy();
  });

  it('方向键移动、回车执行并关闭；到头循环', async () => {
    const a = vi.fn(); const b = vi.fn();
    renderUI(<Harness cmds={[{ id: 'a', label: 'Alpha', run: a }, { id: 'b', label: 'Bravo', run: b }]} />);
    open();
    const input = await dialog();
    expect(screen.getAllByRole('option')[0].getAttribute('aria-selected')).toBe('true');
    fireEvent.keyDown(input, { key: 'ArrowDown' });
    expect(screen.getAllByRole('option')[1].getAttribute('aria-selected')).toBe('true');
    expect(input.getAttribute('aria-activedescendant')).toBe(screen.getAllByRole('option')[1]!.id);
    fireEvent.keyDown(input, { key: 'ArrowDown' });
    expect(screen.getAllByRole('option')[0].getAttribute('aria-selected')).toBe('true');
    fireEvent.keyDown(input, { key: 'ArrowUp' });
    fireEvent.keyDown(input, { key: 'Enter' });
    expect(b).toHaveBeenCalledTimes(1);
    expect(a).not.toHaveBeenCalled();
    await waitFor(() => expect(screen.queryByRole('combobox')).toBeNull());
  });

  it('输入法组合输入中回车不执行', async () => {
    const a = vi.fn();
    renderUI(<Harness cmds={[{ id: 'a', label: 'Alpha', run: a }]} />);
    open();
    const input = await dialog();
    fireEvent.keyDown(input, { key: 'Enter', isComposing: true });
    fireEvent.keyDown(input, { key: 'Enter', keyCode: 229 });
    expect(a).not.toHaveBeenCalled();
    fireEvent.keyDown(input, { key: 'Enter' });
    expect(a).toHaveBeenCalledTimes(1);
  });

  it('关闭后焦点还原；命令自己移走了焦点则不抢回', async () => {
    renderUI(<><button>origin</button><input aria-label="other" /><Harness cmds={[{ id: 'f', label: 'Focus other', run: () => screen.getByLabelText('other').focus() }]} /></>);
    const before = screen.getByText('origin');
    before.focus();
    open();
    await dialog();
    await userEvent.click(screen.getByRole('option', { name: /Focus other/ }));
    await waitFor(() => expect(screen.queryByRole('combobox')).toBeNull());
    await new Promise((r) => setTimeout(r, 50));
    expect(document.activeElement).toBe(screen.getByLabelText('other'));
  });

  it('每次打开查询都是空的；打开即聚焦输入框', async () => {
    renderUI(<Harness cmds={[{ id: 'a', label: 'Alpha', run: () => {} }]} />);
    open();
    const input = await dialog();
    await waitFor(() => expect(document.activeElement).toBe(input));
    await userEvent.type(input, 'zz');
    fireEvent.keyDown(input, { key: 'Escape' });
    await waitFor(() => expect(screen.queryByRole('combobox')).toBeNull());
    open();
    expect((await dialog() as HTMLInputElement).value).toBe('');
    expect(screen.getAllByRole('option')).toHaveLength(1);
  });

  it('命令顺序稳定：deps 变化重新注册后位置不变', async () => {
    function App() {
      const [n, setN] = useState(0);
      return (
        <CommandProvider>
          <button onClick={() => setN(n + 1)}>bump</button>
          <Reg2 label="First" deps={[n]} id="1" />
          <Reg2 label="Second" deps={[0]} id="2" />
          <CommandPalette />
        </CommandProvider>
      );
    }
    function Reg2({ label, id, deps }: { label: string; id: string; deps: unknown[] }) { useRegisterCommands([{ id, label, run: () => {} }], deps); return null; }
    renderUI(<App />);
    await userEvent.click(screen.getByText('bump'));
    await userEvent.click(screen.getByText('bump'));
    open();
    await dialog();
    expect(screen.getAllByRole('option').map((o) => o.textContent)).toEqual(['First', 'Second']);
  });

  it('点击命令执行并关闭', async () => {
    const a = vi.fn();
    renderUI(<Harness cmds={[{ id: 'a', label: 'Alpha', run: a }]} />);
    open();
    await dialog();
    await userEvent.click(screen.getByRole('option', { name: /Alpha/ }));
    expect(a).toHaveBeenCalledTimes(1);
  });

  it('分组标题用 secondary 文字色（tertiary 只限占位符与禁用态）', async () => {
    renderUI(<Harness cmds={[{ id: 'a', label: 'Alpha', group: '导航组', run: vi.fn() }]} />);
    open();
    await dialog();
    const title = await screen.findByText('导航组');
    expect(title.style.color).toBe('var(--glint-text-secondary)');
  });

  it('useRegisterCommands：注册后可搜到，卸载后消失', async () => {
    function App() {
      const [on, setOn] = useState(true);
      return (
        <CommandProvider>
          <button onClick={() => setOn(false)}>off</button>
          {on && <Reg cmds={[{ id: 'x', label: 'Extra', run: () => {} }]} />}
          <CommandPalette />
        </CommandProvider>
      );
    }
    renderUI(<App />);
    open();
    await dialog();
    expect(screen.getByRole('option', { name: /Extra/ })).toBeTruthy();
    fireEvent.keyDown(screen.getByRole('combobox'), { key: 'Escape' });
    await waitFor(() => expect(screen.queryByRole('combobox')).toBeNull());
    await userEvent.click(screen.getByText('off'));
    open();
    await dialog();
    expect(screen.queryByRole('option', { name: /Extra/ })).toBeNull();
  });
});

describe('AppShell 集成', () => {
  function shell(onNavigate = vi.fn(), over: Partial<React.ComponentProps<typeof AppShell>> = {}) {
    return (
      <OrgScopeProvider>
        <AppShell
          app={{ name: 'Demo', logo: <span>L</span>, accountHref: '/account' }} menu={MENU} pathname="/"
          onNavigate={onNavigate} version="1.0.0" {...over}
        >
          <Cur /><div>content</div>
        </AppShell>
      </OrgScopeProvider>
    );
  }

  it('默认命令含可见菜单项与"切换到 <组织>"，执行后导航 / 切换', async () => {
    const onNavigate = vi.fn();
    renderUI(shell(onNavigate, { visibleMenuKeys: ['home', 'rep'] }));
    await screen.findByText('Alice');
    await userEvent.click(screen.getByRole('button', { name: /搜索/ }));
    await dialog();
    expect(screen.getByRole('option', { name: /首页/ })).toBeTruthy();
    expect(screen.queryByRole('option', { name: /管理/ })).toBeNull();
    expect(screen.getByRole('option', { name: /切换到 Beta/ })).toBeTruthy();
    await userEvent.type(screen.getByRole('combobox'), 'report');
    await userEvent.keyboard('{Enter}');
    expect(onNavigate).toHaveBeenCalledWith('/reports');
    await waitFor(() => expect(screen.queryByRole('combobox')).toBeNull());
    open();
    await userEvent.type(await dialog(), 'beta');
    await userEvent.keyboard('{Enter}');
    await waitFor(() => expect(screen.getByTestId('cur').textContent).toBe('Beta'));
  });

  it('切换组织命令不含当前组织；menuLoading 时不注册菜单命令', async () => {
    const { unmount } = renderUI(shell());
    await screen.findByText('Alice');
    open();
    await dialog();
    expect(screen.queryByRole('option', { name: /切换到 Acme/ })).toBeNull();
    expect(screen.getByRole('option', { name: /切换到 Beta/ })).toBeTruthy();
    unmount();
    renderUI(shell(vi.fn(), { menuLoading: true }));
    await screen.findByText('Alice');
    open();
    await dialog();
    expect(screen.queryByRole('option', { name: /首页/ })).toBeNull();
    expect(screen.getByRole('option', { name: /切换到 Beta/ })).toBeTruthy();
  });

  it('顶栏搜索按钮声明快捷键 aria-keyshortcuts；非 Mac 平台提示 Ctrl K', async () => {
    const spy = vi.spyOn(window.navigator, 'platform', 'get').mockReturnValue('Linux x86_64');
    renderUI(shell());
    await screen.findByText('Alice');
    const btn = screen.getByRole('button', { name: /搜索/ });
    await waitFor(() => expect(btn.getAttribute('aria-keyshortcuts')).toBe('Control+K'));
    spy.mockRestore();
  });

  it('单组织时没有切换组织命令；英文界面文案', async () => {
    renderUI(shell(), { me: { ...DEFAULT_ME, orgs: [DEFAULT_ME.orgs[0]!] }, locale: 'en' });
    await screen.findByText('Alice');
    open();
    await dialog();
    expect(screen.queryByRole('option', { name: /Switch to/ })).toBeNull();
    // 3 个菜单项 + 「About / Version」命令
    expect(screen.getAllByRole('option').length).toBe(4);
    expect(screen.getByRole('option', { name: /About \/ Version/ })).toBeTruthy();
  });
});
