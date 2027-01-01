import { describe, expect, it, vi } from 'vitest';
import { useState } from 'react';
import { fireEvent, screen, waitFor, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { House } from 'lucide-react';
import { renderUI } from '../../test/render';
import { OrgScopeProvider } from '../scope/OrgScope';
import type { AboutInfo } from '../components/versionInfo';
import { AppShell, type AppShellProps } from './AppShell';

const MENU = [{ key: 'home', path: '/', label: '首页', icon: House }];
const ABOUT: AboutInfo = { version: '0.3.0', gitSha: 'abc1234', buildTime: '2026-10-08T01:02:03Z', env: 'staging', extra: [{ label: 'Gate 服务端版本', value: '0.2.0' }] };

function shell(over: Partial<AppShellProps> = {}) {
  return (
    <OrgScopeProvider>
      <AppShell
        app={{ name: 'Demo', logo: <span data-testid="app-logo">L</span>, accountHref: '/account' }}
        menu={MENU} pathname="/" onNavigate={vi.fn()} {...over}
      >
        <div>content</div>
      </AppShell>
    </OrgScopeProvider>
  );
}

describe('AppShell 版本信息', () => {
  it('传入 about：侧栏用户菜单下方显示 v0.3.0，点击打开关于对话框（含 extra 行与应用名）', async () => {
    const user = userEvent.setup();
    renderUI(shell({ about: ABOUT }));
    await screen.findByText('Alice');
    // 在用户菜单之后（同一底部区域）
    const badge = screen.getByRole('button', { name: /查看关于信息/ });
    expect(badge.textContent).toBe('v0.3.0');
    const trigger = screen.getByRole('button', { name: /Alice/ });
    expect(trigger.compareDocumentPosition(badge) & Node.DOCUMENT_POSITION_FOLLOWING).toBeTruthy();
    expect(screen.queryByRole('dialog')).toBeNull();
    await user.click(badge);
    const d = await screen.findByRole('dialog');
    expect(within(d).getByText('关于 Demo')).toBeTruthy();
    expect(within(d).getByText('staging')).toBeTruthy();
    expect(within(d).getByText('Gate 服务端版本')).toBeTruthy();
    expect(within(d).getByText('0.2.0')).toBeTruthy();
  });

  it('向后兼容：只传旧的 version / buildTime 也显示徽标，对话框里有构建时间', async () => {
    const user = userEvent.setup();
    renderUI(shell({ version: '1.0.0', buildTime: '2026-10-08T01:02:03Z' }));
    await screen.findByText('Alice');
    await user.click(screen.getByRole('button', { name: /查看关于信息/ }));
    const d = await screen.findByRole('dialog');
    expect(within(d).getByText('v1.0.0')).toBeTruthy();
    expect(within(d).getByText('构建时间')).toBeTruthy();
  });

  it('about 优先于旧的 version', async () => {
    renderUI(shell({ about: ABOUT, version: '9.9.9' }));
    await screen.findByText('Alice');
    expect(screen.getByRole('button', { name: /查看关于信息/ }).textContent).toBe('v0.3.0');
  });

  it('侧栏收起时不显示徽标，展开后恢复', async () => {
    window.localStorage.setItem('glint.shell', JSON.stringify({ collapsed: true }));
    renderUI(shell({ about: ABOUT }));
    await screen.findByRole('button', { name: 'Alice' });
    expect(screen.queryByRole('button', { name: /查看关于信息/ })).toBeNull();
    fireEvent.keyDown(window, { key: 'b', ctrlKey: true });
    expect(await screen.findByRole('button', { name: /查看关于信息/ })).toBeTruthy();
  });

  it('既没有 about 也没有 version：没有版本入口（徽标、菜单项、命令都不出现）', async () => {
    const user = userEvent.setup();
    renderUI(shell());
    await screen.findByText('Alice');
    expect(screen.queryByRole('button', { name: /查看关于信息/ })).toBeNull();
    await user.click(screen.getByRole('button', { name: /Alice/ }));
    await screen.findByText('账号设置');
    expect(screen.queryByText('关于')).toBeNull();
    fireEvent.keyDown(window, { key: 'k', ctrlKey: true });
    await screen.findByRole('combobox');
    expect(screen.queryByRole('option', { name: /关于/ })).toBeNull();
  });

  it('用户菜单有「关于」项（带版本号），点击打开对话框', async () => {
    const user = userEvent.setup();
    renderUI(shell({ about: ABOUT }));
    await user.click(await screen.findByRole('button', { name: /Alice/ }));
    await user.click(await screen.findByText('关于'));
    expect(await screen.findByRole('dialog')).toBeTruthy();
  });

  it('命令面板有「关于 / 版本」命令，执行后打开对话框；可按 version 检索', async () => {
    renderUI(shell({ about: ABOUT }));
    await screen.findByText('Alice');
    fireEvent.keyDown(window, { key: 'k', ctrlKey: true });
    const input = await screen.findByRole('combobox');
    await userEvent.type(input, 'version');
    await userEvent.keyboard('{Enter}');
    const d = await screen.findByRole('dialog', { name: /关于 Demo/ });
    expect(d).toBeTruthy();
    await waitFor(() => expect(screen.queryByRole('combobox')).toBeNull());
  });

  it('about 的 extra 更新（如异步取到 Gate 版本）后，已打开的对话框随之更新', async () => {
    const user = userEvent.setup();
    function Dyn() {
      const [extra, setExtra] = useState<AboutInfo['extra']>(undefined);
      return (
        <>
          <button type="button" onClick={() => setExtra([{ label: 'Gate 服务端版本', value: '0.2.0' }])}>load-extra</button>
          {shell({ about: { version: '0.3.0', extra } })}
        </>
      );
    }
    renderUI(<Dyn />);
    await user.click(await screen.findByRole('button', { name: /查看关于信息/ }));
    const d = await screen.findByRole('dialog');
    expect(within(d).queryByText('Gate 服务端版本')).toBeNull();
    fireEvent.click(screen.getByText('load-extra'));
    expect(await within(d).findByText('Gate 服务端版本')).toBeTruthy();
  });

  it('窄屏：抽屉内的版本徽标点击后关闭抽屉并打开对话框', async () => {
    const orig = window.matchMedia;
    window.matchMedia = ((q: string) => ({
      matches: q.includes('max-width: 767px'), media: q, onchange: null,
      addEventListener() {}, removeEventListener() {}, addListener() {}, removeListener() {}, dispatchEvent: () => false,
    })) as unknown as typeof window.matchMedia;
    try {
      const user = userEvent.setup();
      renderUI(shell({ about: ABOUT }));
      await user.click(await screen.findByRole('button', { name: /打开菜单/ }));
      await user.click(await screen.findByRole('button', { name: /查看关于信息/ }));
      expect(await screen.findByRole('dialog', { name: /关于 Demo/ })).toBeTruthy();
    } finally { window.matchMedia = orig; }
  });
});
