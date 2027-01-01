import { describe, it, expect, vi } from 'vitest';
import { screen, waitFor, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { House } from 'lucide-react';
import { renderUI } from '../../test/render';
import zh from '../../messages/zh.json';
import en from '../../messages/en.json';
import { OrgScopeProvider } from '../scope/OrgScope';
import { AppShell, type AppShellProps } from './AppShell';

// 右上角入口：语言选择 + 头像简单下拉（与左下角 UserMenu 同源）

function shell(over: Partial<AppShellProps> = {}) {
  const onNavigate = vi.fn();
  const props: AppShellProps = {
    app: { name: 'Demo', logo: <span>L</span>, accountHref: '/account' },
    menu: [{ key: 'home', path: '/', label: '首页', icon: House }],
    pathname: '/', onNavigate, version: '1.0.0', children: <div>content</div>, ...over,
  };
  return { props, onNavigate };
}

/** 模拟 matchMedia：仅窄屏查询返回 narrow */
function mockNarrow(narrow: boolean): () => void {
  const orig = window.matchMedia;
  window.matchMedia = ((q: string) => ({
    matches: q.includes('max-width: 767px') ? narrow : false, media: q, onchange: null,
    addEventListener() {}, removeEventListener() {}, addListener() {}, removeListener() {}, dispatchEvent: () => false,
  })) as unknown as typeof window.matchMedia;
  return () => { window.matchMedia = orig; };
}

const banner = (): HTMLElement => screen.getByRole('banner');
const langButton = (): HTMLElement => within(banner()).getByRole('button', { name: /^语言/ });
const avatarButton = (): HTMLElement => within(banner()).getByRole('button', { name: '账号菜单' });
/** 当前打开的下拉菜单（侧栏导航也是 role=menu，按浮层定位） */
const popupMenu = (): Promise<HTMLElement> => waitFor(() => {
  const el = document.querySelector<HTMLElement>('.ant-dropdown:not(.ant-dropdown-hidden) [role="menu"]');
  if (!el) throw new Error('dropdown menu not open');
  return el;
});
const ready = async (): Promise<void> => { await screen.findByText('content'); await screen.findByText('Alice'); };

/** 用假的 window.location 捕获整页跳转 */
function stubLocation(pathname: string, search = '', hash = ''): { href: () => string; restore: () => void } {
  const orig = Object.getOwnPropertyDescriptor(window, 'location')!;
  const loc = { pathname, search, hash, href: `${pathname}${search}${hash}` };
  Object.defineProperty(window, 'location', { configurable: true, value: loc });
  return { href: () => loc.href, restore: () => Object.defineProperty(window, 'location', orig) };
}

describe('Topbar 右上角入口', () => {
  it('顺序：topbarExtra、通知、语言、主题、头像', async () => {
    const { props } = shell({
      topbarExtra: <button>extra</button>,
      notifications: { unreadCount: 0, load: async () => ({ items: [], nextCursor: null }), markRead: async () => {}, markAllRead: async () => {}, onOpenItem: () => {} },
    });
    renderUI(<OrgScopeProvider><AppShell {...props} /></OrgScopeProvider>);
    await ready();
    const b = banner();
    const lang = langButton();
    expect(lang.textContent).toContain('简体中文');
    const order = [
      within(b).getByRole('button', { name: 'extra' }),
      within(b).getByRole('button', { name: '通知' }),
      lang,
      within(b).getByRole('radiogroup', { name: '主题' }),
      avatarButton(),
    ];
    for (let i = 1; i < order.length; i++) {
      expect(order[i - 1]!.compareDocumentPosition(order[i]!) & Node.DOCUMENT_POSITION_FOLLOWING).toBeTruthy();
    }
    expect(avatarButton().getAttribute('aria-haspopup')).toBe('menu');
  });

  it('头像下拉：姓名、邮箱（不可点）、账号设置（同 accountHref + hrefOf）、退出登录', async () => {
    const user = userEvent.setup();
    const { props, onNavigate } = shell({ hrefOf: (p) => `/zh${p}` });
    renderUI(<OrgScopeProvider><AppShell {...props} /></OrgScopeProvider>);
    await ready();
    await user.click(avatarButton());
    const menu = await popupMenu();
    expect(within(menu).getByText('Alice')).toBeTruthy();
    expect(within(menu).getByText('alice@example.com')).toBeTruthy();
    const header = within(menu).getByText('alice@example.com').closest('[role="menuitem"]')!;
    expect(header.getAttribute('aria-disabled')).toBe('true');
    expect(within(menu).getByText(/^退出登录$/)).toBeTruthy();
    // 简单下拉：不含主题 / 语言 / 关于
    expect(within(menu).queryByText('主题')).toBeNull();
    expect(within(menu).queryByText('语言')).toBeNull();
    const account = within(menu).getByRole('link', { name: '账号设置' });
    expect(account.getAttribute('href')).toBe('/zh/account');
    await user.click(account);
    expect(onNavigate).toHaveBeenCalledWith('/account');
  });

  it('退出登录走与左下角相同的 logout（失败同样提示 logoutFailed）', async () => {
    const user = userEvent.setup();
    const { props, onNavigate } = shell();
    renderUI(<OrgScopeProvider><AppShell {...props} /></OrgScopeProvider>, { logoutStatus: 500 });
    await ready();
    await user.click(avatarButton());
    await user.click(within(await popupMenu()).getByText(/^退出登录$/));
    expect(await screen.findByText('退出失败，请重试')).toBeTruthy();
    expect(onNavigate).not.toHaveBeenCalled();
  });

  it('语言切换：整页跳到对应 locale 路径（保留查询串与 hash），使用 AppShell 的 locales', async () => {
    const user = userEvent.setup();
    const loc = stubLocation('/zh/projects/1', '?tab=a', '#x');
    try {
      const { props } = shell({ locales: ['zh', 'en', 'ja'] });
      renderUI(<OrgScopeProvider><AppShell {...props} /></OrgScopeProvider>);
      await ready();
      await user.click(langButton());
      const menu = await popupMenu();
      expect(within(menu).getByText('简体中文')).toBeTruthy();
      expect(within(menu).getByText('English')).toBeTruthy();
      expect(within(menu).getAllByRole('menuitem')).toHaveLength(3);
      // Beta 语言用自身书写的名称（不随界面语言变化）
      expect(within(menu).getByText('日本語')).toBeTruthy();
      // 当前语言：点击不跳转
      await user.click(within(menu).getByText('简体中文'));
      expect(loc.href()).toBe('/zh/projects/1?tab=a#x');
      await user.click(langButton());
      await user.click(within(await popupMenu()).getByText('English'));
      expect(loc.href()).toBe('/en/projects/1?tab=a#x');
    } finally { loc.restore(); }
  });

  it('英文界面：触发器显示 English，头像按钮名为 Account menu', async () => {
    const { props } = shell();
    renderUI(<OrgScopeProvider><AppShell {...props} /></OrgScopeProvider>, { locale: 'en' });
    await ready();
    expect(within(banner()).getByRole('button', { name: /^Language/ }).textContent).toContain('English');
    expect(within(banner()).getByRole('button', { name: 'Account menu' })).toBeTruthy();
  });

  it('窄屏：无语言选择，头像保留', async () => {
    const restore = mockNarrow(true);
    try {
      const { props } = shell();
      renderUI(<OrgScopeProvider><AppShell {...props} /></OrgScopeProvider>);
      await screen.findByText('content');
      await waitFor(() => expect(screen.getByRole('button', { name: '打开菜单' })).toBeTruthy());
      expect(await within(banner()).findByRole('button', { name: '账号菜单' })).toBeTruthy();
      expect(within(banner()).queryByRole('button', { name: /^语言/ })).toBeNull();
    } finally { restore(); }
  });

  it('guest 未登录：无头像，语言选择保留', async () => {
    const { props } = shell({ guest: { loginHref: '/auth/login' } });
    renderUI(<OrgScopeProvider><AppShell {...props} /></OrgScopeProvider>, { me: null });
    expect(await screen.findByRole('link', { name: /^登\s?录$/ })).toBeTruthy();
    expect(langButton()).toBeTruthy();
    expect(within(banner()).queryByRole('button', { name: '账号菜单' })).toBeNull();
  });

  it('新增文案 zh / en key 一致', () => {
    const keys = ['userMenu', 'languageCurrent'] as const;
    for (const k of keys) {
      expect(typeof (zh.glint.shell as Record<string, string>)[k]).toBe('string');
      expect(typeof (en.glint.shell as Record<string, string>)[k]).toBe('string');
    }
  });
});
