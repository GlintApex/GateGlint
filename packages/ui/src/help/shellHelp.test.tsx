import { beforeAll, beforeEach, describe, expect, it, vi } from 'vitest';
import { fireEvent, screen, waitFor, within } from '@testing-library/react';
import { House } from 'lucide-react';
import { renderUI } from '../../test/render';
import { OrgScopeProvider } from '../scope/OrgScope';
import { AppShell, type AppShellProps } from '../shell/AppShell';
import { HelpLink } from './index';
import { clearHelpCache } from './load';
import { HELP_EN, HELP_ZH, LOG_ZH } from '../../test/helpFixtures';
import type { HelpOptions } from './types';

// AppShell 的 help / userMenuItems：外壳渲染较重，单独一个文件（与其它帮助用例并行跑）
const loadHelp = vi.fn(async (lang: string) => (lang === 'en' ? HELP_EN : HELP_ZH));
const loadChangelog = vi.fn(async () => LOG_ZH);
// 外壳按需加载的帮助块：先预热模块，避免首个用例里懒加载超出 findBy 的等待时间
beforeAll(async () => { await import('./ShellHelp'); await import('../nav/shortcuts'); });
beforeEach(() => { clearHelpCache(); loadHelp.mockClear(); });

describe('AppShell help / userMenuItems', () => {
  const MENU = [{ key: 'home', path: '/', label: '首页', icon: House }];
  function shell(over: Partial<AppShellProps> = {}): React.ReactElement {
    return (
      <OrgScopeProvider>
        <AppShell app={{ name: 'Demo', logo: null, accountHref: '/account' }} menu={MENU} pathname="/" onNavigate={vi.fn()} about={{ version: '2.1.0' }} {...over}>
          <HelpLink slug="faq">内容里的帮助链接</HelpLink>
        </AppShell>
      </OrgScopeProvider>
    );
  }

  const HELP: HelpOptions = { loadHelp, loadChangelog, latestVersion: { version: '2.1.0', docVersion: '1.3.0', docUpdatedAt: '2026-12-08' }, sourceLang: 'en', storageKey: 'shell' };
  const openMenu = async (trigger: HTMLElement, marker: string): Promise<HTMLElement> => {
    fireEvent.click(trigger);
    return waitFor(() => screen.getAllByRole('menu').find((m) => within(m).queryByText(marker))!);
  };

  it('传 help：顶栏「?」（未读带状态）；用户菜单有帮助两项与自定义项；外壳内组件无需 Provider', async () => {
    const onNavigate = vi.fn();
    renderUI(shell({ onNavigate, help: HELP, userMenuItems: [{ key: 'billing', label: '账单', icon: House, path: '/billing' }] }));
    await screen.findByText('Alice');
    expect(await screen.findByRole('button', { name: '帮助（有新版本）' }, { timeout: 5000 })).toBeTruthy();
    expect(screen.getByRole('link', { name: '内容里的帮助链接' }).getAttribute('href')).toBe('/help/faq');
    const menu = await openMenu(screen.getByRole('button', { name: /Alice/ }), '账号设置');
    expect(within(menu).getByRole('link', { name: '版本更新说明（有新版本）' }).getAttribute('href')).toBe('/changelog');
    expect(within(menu).getByRole('link', { name: '帮助中心' }).getAttribute('href')).toBe('/help');
    fireEvent.click(within(menu).getByText('账单'));
    expect(onNavigate).toHaveBeenCalledWith('/billing');
  });

  it('传 help：关于对话框显示手册版本', async () => {
    renderUI(shell({ help: HELP }));
    const entry = await screen.findByRole('button', { name: '帮助（有新版本）' }, { timeout: 5000 });
    const menu = await openMenu(entry, '键盘快捷键');
    fireEvent.click(within(menu).getByText('关于'));
    const d = await screen.findByRole('dialog', {}, { timeout: 5000 });
    expect(within(d).getByText('手册')).toBeTruthy();
    expect(within(d).getByText(/v1\.3\.0 · 更新于/)).toBeTruthy();
  });

  it('不传 help：没有「?」入口，也不加载帮助块', async () => {
    renderUI(shell());
    await screen.findByText('Alice');
    expect(screen.queryByRole('button', { name: /^帮助/ })).toBeNull();
    expect(loadHelp).not.toHaveBeenCalled();
  });
});
