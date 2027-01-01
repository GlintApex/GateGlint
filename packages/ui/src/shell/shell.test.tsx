import { describe, it, expect, vi, afterEach } from 'vitest';
import { useState } from 'react';
import { act, fireEvent, screen, waitFor, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import type { MenuProps } from 'antd';
import { Boxes, House, Settings, Shield, Users } from 'lucide-react';
import type { GlintMe } from '@glintapex/auth-web';
import { DEFAULT_ME, renderUI } from '../../test/render';
import { OrgScopeProvider, useOrgScope } from '../scope/OrgScope';
import { AppShell, activeMenuKey, type AppShellProps, type ShellMenuItem } from './AppShell';
import { OrgSwitcher } from './OrgSwitcher';
import { UserMenu } from './UserMenu';
import { menuSignature } from './Sidebar';

// 包一层 antd Menu 以记录侧栏菜单（mode=inline）收到的 items，用于验证菜单结构按签名 memo（仍渲染真实组件）
const navItemsLog = vi.hoisted(() => [] as unknown[][]);
vi.mock('antd', async (orig) => {
  const mod = await orig<typeof import('antd')>();
  const Real = mod.Menu;
  function SpyMenu(p: MenuProps) {
    if (p.mode === 'inline') navItemsLog.push((p.items ?? []) as unknown[]);
    return <Real {...p} />;
  }
  return { ...mod, Menu: Object.assign(SpyMenu, { Item: Real.Item, SubMenu: Real.SubMenu, ItemGroup: Real.ItemGroup, Divider: Real.Divider }) };
});

const MENU: ShellMenuItem[] = [
  { key: 'home', path: '/', label: '首页', icon: House },
  { key: 'admin', path: '/admin', label: '管理', icon: Shield },
];

function shell(over: Partial<AppShellProps> = {}) {
  const onNavigate = vi.fn();
  const props: AppShellProps = {
    app: { name: 'Demo', logo: <span data-testid="app-logo">L</span>, accountHref: '/account' },
    menu: MENU, pathname: '/', onNavigate, version: '1.0.0', children: <div>content</div>, ...over,
  };
  return { props, onNavigate };
}

const ME_NO_ORG: GlintMe = { ...DEFAULT_ME, orgs: [] };
const ME_ONE_ORG: GlintMe = { ...DEFAULT_ME, orgs: [DEFAULT_ME.orgs[0]!] };
// 组织可带可选的 logo / role（Gate 下发时显示，未下发时降级）
const ME_ROLES = {
  ...DEFAULT_ME,
  orgs: [{ ...DEFAULT_ME.orgs[0]!, role: 'owner' }, { ...DEFAULT_ME.orgs[1]!, role: 'member' }],
} satisfies GlintMe;
const ME_MANY = {
  ...DEFAULT_ME,
  orgs: Array.from({ length: 8 }, (_, i) => ({ id: `o${i}`, gateOrgId: `0192f3a4-5b6c-7d8e-9f01-00000000000${i}`, name: `Org ${String.fromCharCode(65 + i)}${i === 5 ? ' Special' : ''}` })),
} satisfies GlintMe;

/** 模拟 matchMedia：仅窄屏查询返回 narrow */
function mockNarrow(narrow: boolean): () => void {
  const orig = window.matchMedia;
  window.matchMedia = ((q: string) => ({
    matches: q.includes('max-width: 767px') ? narrow : false, media: q, onchange: null,
    addEventListener() {}, removeEventListener() {}, addListener() {}, removeListener() {}, dispatchEvent: () => false,
  })) as unknown as typeof window.matchMedia;
  return () => { window.matchMedia = orig; };
}

const nav = (): HTMLElement => screen.getByRole('navigation', { name: '主导航' });
const ready = async (): Promise<void> => { await screen.findByText('content'); await screen.findByText('Alice'); };

afterEach(() => { navItemsLog.length = 0; });

describe('activeMenuKey', () => {
  const menu: ShellMenuItem[] = [
    { key: 'home', path: '/', label: 'h', icon: House },
    { key: 'admin', path: '/admin', label: 'a', icon: Shield },
    { key: 'users', path: '/admin/users', label: 'u', icon: Users },
    { key: 'adm2', path: '/administrator', label: 'x', icon: Boxes },
  ];
  it('按路径段前缀最长匹配', () => {
    expect(activeMenuKey(menu, '/admin/users')).toBe('users');
    expect(activeMenuKey(menu, '/admin/users/42')).toBe('users');
    expect(activeMenuKey(menu, '/admin/orgs')).toBe('admin');
    expect(activeMenuKey(menu.filter((m) => m.key !== 'users'), '/admin/users')).toBe('admin');
  });
  it('/administrator 不匹配 /admin', () => {
    expect(activeMenuKey(menu, '/administrator')).toBe('adm2');
    expect(activeMenuKey(menu.filter((m) => m.key !== 'adm2'), '/administrator')).toBeNull();
  });
  it('/ 仅精确匹配', () => {
    expect(activeMenuKey(menu, '/')).toBe('home');
    expect(activeMenuKey(menu, '/unknown')).toBeNull();
  });
});

describe('menuSignature', () => {
  it('图标无 displayName / name 时按引用区分；同一引用签名稳定', () => {
    const anonA = { $$typeof: Symbol.for('react.forward_ref'), render: () => null } as unknown as ShellMenuItem['icon'];
    const anonB = { $$typeof: Symbol.for('react.forward_ref'), render: () => null } as unknown as ShellMenuItem['icon'];
    const sig = (icon: ShellMenuItem['icon']): string => menuSignature([{ key: 'k', path: '/k', label: 'K', icon }]);
    expect(sig(anonA)).toBe(sig(anonA));
    expect(sig(anonA)).not.toBe(sig(anonB));
    expect(sig(House)).not.toBe(sig(Shield));
  });
});

describe('AppShell 布局与菜单', () => {
  it('有 nav / header / main 地标；每项渲染 lucide 图标；点击菜单回调 onNavigate', async () => {
    const { props, onNavigate } = shell();
    renderUI(<OrgScopeProvider><AppShell {...props} /></OrgScopeProvider>);
    await ready();
    expect(screen.getByRole('banner')).toBeTruthy();
    expect(within(screen.getByRole('main')).getByText('content')).toBeTruthy();
    for (const key of ['home', 'admin']) {
      const li = screen.getByTestId(`nav-${key}`).closest('li')!;
      expect(li.querySelector('svg.lucide')).toBeTruthy();
    }
    expect(within(nav()).getByText('管理')).toBeTruthy();
    act(() => screen.getByTestId('nav-admin').click());
    expect(onNavigate).toHaveBeenCalledWith('/admin');
  });

  it('菜单链接带 href；修饰键点击交给浏览器，不触发 onNavigate', async () => {
    const { props, onNavigate } = shell();
    renderUI(<OrgScopeProvider><AppShell {...props} /></OrgScopeProvider>);
    const a = await screen.findByTestId('nav-admin');
    expect(a.getAttribute('href')).toBe('/admin');
    // jsdom 未实现导航：在 document 捕获阶段拦下浏览器默认行为，避免噪声（修饰键点击会阻止冒泡，冒泡阶段收不到）
    const stop = (e: Event): void => e.preventDefault();
    document.addEventListener('click', stop, true);
    fireEvent.click(a, { ctrlKey: true });
    fireEvent.click(a, { metaKey: true });
    fireEvent.click(a, { shiftKey: true });
    document.removeEventListener('click', stop, true);
    expect(onNavigate).not.toHaveBeenCalled();
    fireEvent.click(a);
    expect(onNavigate).toHaveBeenCalledWith('/admin');
  });

  it('hrefOf：菜单、账号设置与面包屑链接的 href 本地化，onNavigate 仍收到原始 path', async () => {
    const user = userEvent.setup();
    const { props, onNavigate } = shell({ hrefOf: (path) => `/en${path === '/' ? '' : path}`, breadcrumbs: [{ label: 'Root', path: '/' }, { label: 'Here' }] });
    renderUI(<OrgScopeProvider><AppShell {...props} /></OrgScopeProvider>);
    await ready();
    expect(screen.getByTestId('nav-admin').getAttribute('href')).toBe('/en/admin');
    expect(screen.getByTestId('nav-home').getAttribute('href')).toBe('/en');
    expect(screen.getByRole('link', { name: 'Root' }).getAttribute('href')).toBe('/en');
    act(() => screen.getByTestId('nav-admin').click());
    expect(onNavigate).toHaveBeenCalledWith('/admin');
    await user.click(screen.getByRole('button', { name: /Alice/ }));
    const account = await screen.findByRole('link', { name: '账号设置' });
    expect(account.getAttribute('href')).toBe('/en/account');
  });

  it('内容区默认带 24 内边距；contentPadding={false} 时不加', async () => {
    const { props } = shell();
    const r = renderUI(<OrgScopeProvider><AppShell {...props} /></OrgScopeProvider>);
    const main = (await screen.findByText('content')).closest('main') as HTMLElement;
    expect(main.style.padding).toBe('24px');
    r.unmount();
    renderUI(<OrgScopeProvider><AppShell {...props} contentPadding={false} /></OrgScopeProvider>);
    const main2 = (await screen.findByText('content')).closest('main') as HTMLElement;
    expect(main2.style.padding).toBe('');
  });

  it('locales：用户菜单的语言列表跟随 App 配置（默认 zh / en）', async () => {
    const user = userEvent.setup();
    const { props } = shell({ locales: ['zh', 'en', 'ja'] });
    renderUI(<OrgScopeProvider><AppShell {...props} /></OrgScopeProvider>);
    await ready();
    await user.click(screen.getByRole('button', { name: /Alice/ }));
    // 限定在下拉浮层内：顶栏右上角的语言选择触发器也显示当前语言名
    const popup = await waitFor(() => {
      const el = document.querySelector<HTMLElement>('.ant-dropdown:not(.ant-dropdown-hidden)');
      expect(el).not.toBeNull();
      return el!;
    });
    expect(within(popup).getByText('简体中文')).toBeTruthy();
    expect(within(popup).getByText('English')).toBeTruthy();
    expect(within(popup).getByText('日本語')).toBeTruthy();
  });

  it('嵌套路径选中：/admin/users 选中 /admin，/administrator 不会误选', async () => {
    const { props } = shell({ pathname: '/admin/users', menu: [...MENU, { key: 'adm2', path: '/administrator', label: '另一个', icon: Boxes }] });
    renderUI(<OrgScopeProvider><AppShell {...props} /></OrgScopeProvider>);
    await ready();
    const selected = (key: string): boolean => !!screen.getByTestId(`nav-${key}`).closest('.ant-menu-item-selected');
    expect(selected('admin')).toBe(true);
    expect(selected('adm2')).toBe(false);
    expect(selected('home')).toBe(false);
  });

  it('visibleMenuKeys：null 全部可见；[] 全部隐藏；未知 key 被忽略', async () => {
    const { props } = shell();
    const a = renderUI(<OrgScopeProvider><AppShell {...props} visibleMenuKeys={null} /></OrgScopeProvider>);
    await ready();
    expect(screen.getByTestId('nav-home')).toBeTruthy();
    expect(screen.getByTestId('nav-admin')).toBeTruthy();
    a.unmount();
    const b = renderUI(<OrgScopeProvider><AppShell {...props} visibleMenuKeys={[]} /></OrgScopeProvider>);
    await ready();
    expect(screen.queryAllByTestId(/^nav-/)).toHaveLength(0);
    b.unmount();
    renderUI(<OrgScopeProvider><AppShell {...props} visibleMenuKeys={['home', 'ghost']} /></OrgScopeProvider>);
    await ready();
    expect(screen.getByTestId('nav-home')).toBeTruthy();
    expect(screen.queryByTestId('nav-admin')).toBeNull();
  });

  it('menuLoading 时不渲染菜单项', async () => {
    const { props } = shell({ menuLoading: true });
    renderUI(<OrgScopeProvider><AppShell {...props} /></OrgScopeProvider>);
    await ready();
    expect(screen.queryAllByTestId(/^nav-/)).toHaveLength(0);
  });

  it('菜单以签名 memo：menu 以内联新数组传入、visibleMenuKeys 变化时，菜单项对象引用不变', async () => {
    function Harness() {
      const [keys, setKeys] = useState<string[]>(['home']);
      return (
        <>
          <button onClick={() => setKeys(['home', 'admin'])}>grant</button>
          {/* 每次渲染都是新的 menu 数组 */}
          <AppShell app={{ name: 'Demo', logo: null, accountHref: '/account' }} menu={MENU.map((m) => ({ ...m }))} pathname="/" onNavigate={() => {}} version="1" visibleMenuKeys={keys}>content</AppShell>
        </>
      );
    }
    renderUI(<OrgScopeProvider><Harness /></OrgScopeProvider>);
    await ready();
    expect(screen.queryByTestId('nav-admin')).toBeNull();
    act(() => screen.getByText('grant').click());
    await waitFor(() => expect(screen.getByTestId('nav-admin')).toBeTruthy());
    expect(navItemsLog.length).toBeGreaterThan(1);
    const homeRefs = new Set(navItemsLog.map((items) => items.find((i) => (i as { key: string }).key === 'home')));
    expect(homeRefs.size).toBe(1);
  });

  it('分组标题仅展开时显示', async () => {
    const menu: ShellMenuItem[] = [
      { key: 'home', path: '/', label: '首页', icon: House },
      { key: 'users', path: '/admin/users', label: '用户', icon: Users, group: '平台管理' },
      { key: 'settings', path: '/admin/settings', label: '设置', icon: Settings, group: '平台管理' },
    ];
    const { props } = shell({ menu });
    renderUI(<OrgScopeProvider><AppShell {...props} /></OrgScopeProvider>);
    await ready();
    expect(within(nav()).getByText('平台管理')).toBeTruthy();
    await userEvent.click(screen.getByRole('button', { name: '收起侧栏' }));
    await waitFor(() => expect(within(nav()).queryByText('平台管理')).toBeNull());
    expect(screen.getByTestId('nav-users')).toBeTruthy();
  });

  it('收起：按钮 aria-expanded 切换；收起后只剩图标且悬停出现提示；写入存储', async () => {
    const { props } = shell({ pathname: '/' });
    renderUI(<OrgScopeProvider><AppShell {...props} /></OrgScopeProvider>);
    await ready();
    const btn = screen.getByRole('button', { name: '收起侧栏' });
    expect(btn.getAttribute('aria-expanded')).toBe('true');
    await userEvent.click(btn);
    const expandBtn = await screen.findByRole('button', { name: '展开侧栏' });
    expect(expandBtn.getAttribute('aria-expanded')).toBe('false');
    expect(JSON.parse(window.localStorage.getItem('glint.shell')!)).toEqual({ collapsed: true });
    const admin = screen.getByTestId('nav-admin');
    expect(admin.textContent).toBe('');
    expect(admin.getAttribute('aria-label')).toBe('管理');
    expect(admin.closest('li')!.querySelector('svg.lucide')).toBeTruthy();
    expect(screen.queryByText('管理')).toBeNull();
    fireEvent.mouseEnter(admin.closest('li')!);
    expect(await screen.findByText('管理')).toBeTruthy();
  });

  it('⌘B / Ctrl+B 切换收起并写入存储；在输入框中不响应', async () => {
    const { props } = shell({ storageKey: 'demo.shell' });
    renderUI(<OrgScopeProvider><AppShell {...props}><input aria-label="field" /></AppShell></OrgScopeProvider>);
    await screen.findByText('Alice');
    fireEvent.keyDown(window, { key: 'b', metaKey: true });
    expect(await screen.findByRole('button', { name: '展开侧栏' })).toBeTruthy();
    expect(JSON.parse(window.localStorage.getItem('demo.shell')!)).toEqual({ collapsed: true });
    fireEvent.keyDown(window, { key: 'B', ctrlKey: true });
    expect(await screen.findByRole('button', { name: '收起侧栏' })).toBeTruthy();
    expect(JSON.parse(window.localStorage.getItem('demo.shell')!)).toEqual({ collapsed: false });
    fireEvent.keyDown(screen.getByLabelText('field'), { key: 'b', ctrlKey: true });
    expect(screen.getByRole('button', { name: '收起侧栏' })).toBeTruthy();
  });

  it('⌘B 在 textarea、contenteditable 中不响应；按住重复（e.repeat）不连续切换', async () => {
    const { props } = shell();
    renderUI(
      <OrgScopeProvider>
        <AppShell {...props}>
          <textarea aria-label="area" />
          <div contentEditable suppressContentEditableWarning data-testid="rich"><span data-testid="rich-inner">x</span></div>
        </AppShell>
      </OrgScopeProvider>,
    );
    await screen.findByText('Alice');
    fireEvent.keyDown(screen.getByLabelText('area'), { key: 'b', metaKey: true });
    fireEvent.keyDown(screen.getByTestId('rich'), { key: 'b', metaKey: true });
    fireEvent.keyDown(screen.getByTestId('rich-inner'), { key: 'b', ctrlKey: true });
    fireEvent.keyDown(window, { key: 'b', metaKey: true, repeat: true });
    expect(screen.getByRole('button', { name: '收起侧栏' })).toBeTruthy();
    expect(window.localStorage.getItem('glint.shell')).toBeNull();
  });

  it('挂载后从存储恢复收起状态；存储不可用或内容损坏时按展开处理', async () => {
    window.localStorage.setItem('glint.shell', JSON.stringify({ collapsed: true }));
    const { props } = shell();
    const r = renderUI(<OrgScopeProvider><AppShell {...props} /></OrgScopeProvider>);
    expect(await screen.findByRole('button', { name: '展开侧栏' })).toBeTruthy();
    r.unmount();
    window.localStorage.setItem('glint.shell', '{bad json');
    const r2 = renderUI(<OrgScopeProvider><AppShell {...props} /></OrgScopeProvider>);
    await ready();
    expect(screen.getByRole('button', { name: '收起侧栏' })).toBeTruthy();
    r2.unmount();
    const get = vi.spyOn(Storage.prototype, 'getItem').mockImplementation(() => { throw new Error('denied'); });
    const set = vi.spyOn(Storage.prototype, 'setItem').mockImplementation(() => { throw new Error('denied'); });
    try {
      renderUI(<OrgScopeProvider><AppShell {...props} /></OrgScopeProvider>);
      await ready();
      await userEvent.click(screen.getByRole('button', { name: '收起侧栏' }));
      expect(await screen.findByRole('button', { name: '展开侧栏' })).toBeTruthy();
    } finally { get.mockRestore(); set.mockRestore(); }
  });

  it('面包屑：默认取当前菜单项；传入时按传入渲染，带 path 的项走 onNavigate', async () => {
    const { props, onNavigate } = shell({ pathname: '/admin/x' });
    const r = renderUI(<OrgScopeProvider><AppShell {...props} /></OrgScopeProvider>);
    await ready();
    const crumbs = (): HTMLElement => screen.getByRole('navigation', { name: '面包屑' });
    expect(within(crumbs()).getByText('管理')).toBeTruthy();
    r.unmount();
    renderUI(<OrgScopeProvider><AppShell {...props} breadcrumbs={[{ label: '管理', path: '/admin' }, { label: '详情' }]} /></OrgScopeProvider>);
    await ready();
    expect(within(crumbs()).getByText('详情')).toBeTruthy();
    act(() => within(crumbs()).getByText('管理').click());
    expect(onNavigate).toHaveBeenCalledWith('/admin');
  });

  it('topbarExtra 渲染在顶栏', async () => {
    const { props } = shell({ topbarExtra: <button>bell</button> });
    renderUI(<OrgScopeProvider><AppShell {...props} /></OrgScopeProvider>);
    await ready();
    expect(within(screen.getByRole('banner')).getByRole('button', { name: 'bell' })).toBeTruthy();
  });

  it('菜单项缺图标时报错提示（运行时校验）', async () => {
    const err = vi.spyOn(console, 'error').mockImplementation(() => {});
    try {
      const { props } = shell({ menu: [{ key: 'x', path: '/x', label: 'X' } as unknown as ShellMenuItem] });
      renderUI(<OrgScopeProvider><AppShell {...props} /></OrgScopeProvider>);
      await ready();
      expect(err.mock.calls.some((c) => String(c[0]).includes('icon'))).toBe(true);
    } finally { err.mockRestore(); }
  });
});

describe('AppShell 菜单徽标（menuBadges）', () => {
  const badgeIn = (key: string): Element | null => screen.getByTestId(`nav-${key}`).closest('li')!.querySelector('.ant-badge');

  it('不传 menuBadges 时导航内没有徽标（其他使用方 DOM 不变）', async () => {
    renderUI(<OrgScopeProvider><AppShell {...shell().props} /></OrgScopeProvider>);
    await ready();
    expect(nav().querySelector('.ant-badge')).toBeNull();
    expect(screen.getByTestId('nav-admin').hasAttribute('aria-label')).toBe(false);
  });

  it('展开态：链接可访问名带数量、可见数字；>99 显示 99+；小数向下取整；0 / 0.5 / 负数 / NaN / 未知 key 不显示', async () => {
    const r = renderUI(<OrgScopeProvider><AppShell {...shell({ menuBadges: { admin: 3 } }).props} /></OrgScopeProvider>);
    await ready();
    const a = screen.getByTestId('nav-admin');
    expect(a.getAttribute('aria-label')).toBe('管理，3 条待办');
    expect(badgeIn('admin')?.textContent).toBe('3');
    expect(badgeIn('home')).toBeNull();
    r.unmount();
    const r2 = renderUI(<OrgScopeProvider><AppShell {...shell({ menuBadges: { admin: 120 } }).props} /></OrgScopeProvider>);
    await ready();
    expect(badgeIn('admin')?.textContent).toBe('99+');
    expect(screen.getByTestId('nav-admin').getAttribute('aria-label')).toBe('管理，120 条待办');
    r2.unmount();
    // 小数先向下取整：2.5 显示 2（读「2 条待办」而非「2.5 条」）；0.5 取整为 0 不显示
    const r4 = renderUI(<OrgScopeProvider><AppShell {...shell({ menuBadges: { admin: 2.5 } }).props} /></OrgScopeProvider>);
    await ready();
    expect(badgeIn('admin')?.textContent).toBe('2');
    expect(screen.getByTestId('nav-admin').getAttribute('aria-label')).toBe('管理，2 条待办');
    r4.unmount();
    for (const v of [0, 0.5, -1, Number.NaN, Number.POSITIVE_INFINITY]) {
      const r3 = renderUI(<OrgScopeProvider><AppShell {...shell({ menuBadges: { admin: v, nope: 4 } }).props} /></OrgScopeProvider>);
      await ready();
      expect(nav().querySelector('.ant-badge'), String(v)).toBeNull();
      expect(screen.getByTestId('nav-admin').hasAttribute('aria-label')).toBe(false);
      r3.unmount();
    }
  });

  it('收起态：图标处显示圆点，链接可访问名仍带数量', async () => {
    renderUI(<OrgScopeProvider><AppShell {...shell({ menuBadges: { admin: 3 } }).props} /></OrgScopeProvider>);
    await ready();
    await userEvent.click(screen.getByRole('button', { name: '收起侧栏' }));
    await screen.findByRole('button', { name: '展开侧栏' });
    const li = screen.getByTestId('nav-admin').closest('li')!;
    const dot = li.querySelector('.ant-badge-dot');
    expect(dot).toBeTruthy();
    expect(dot!.closest('.ant-badge')!.querySelector('svg.lucide')).toBeTruthy();
    expect(screen.getByTestId('nav-admin').getAttribute('aria-label')).toBe('管理，3 条待办');
  });

  it('窄屏抽屉里同样显示徽标', async () => {
    const restore = mockNarrow(true);
    try {
      renderUI(<OrgScopeProvider><AppShell {...shell({ menuBadges: { admin: 3 } }).props} /></OrgScopeProvider>);
      await screen.findByText('content');
      await userEvent.click(await screen.findByRole('button', { name: '打开菜单' }));
      const dialog = await screen.findByRole('dialog', { name: '导航菜单' });
      const a = within(dialog).getByTestId('nav-admin');
      expect(a.getAttribute('aria-label')).toBe('管理，3 条待办');
      expect(a.closest('li')!.querySelector('.ant-badge')?.textContent).toBe('3');
    } finally { restore(); }
  });

  it('同一 key 的计数变化时徽标跟着更新', async () => {
    function Harness() {
      const [n, setN] = useState(3);
      return (
        <>
          <button onClick={() => setN(5)}>bump</button>
          <AppShell app={{ name: 'Demo', logo: null, accountHref: '/account' }} menu={MENU} pathname="/" onNavigate={() => {}} version="1" menuBadges={{ admin: n }}>content</AppShell>
        </>
      );
    }
    renderUI(<OrgScopeProvider><Harness /></OrgScopeProvider>);
    await ready();
    expect(badgeIn('admin')?.textContent).toBe('3');
    act(() => screen.getByText('bump').click());
    await waitFor(() => expect(screen.getByTestId('nav-admin').getAttribute('aria-label')).toBe('管理，5 条待办'));
    // antd 数字徽标有滚动动画，过渡中 textContent 含新旧数字
    await waitFor(() => expect(badgeIn('admin')?.textContent).toBe('5'));
  });

  it('内联新建但值不变的 menuBadges 不让菜单项重建', async () => {
    function Harness() {
      const [, setTick] = useState(0);
      return (
        <>
          <button onClick={() => setTick((x) => x + 1)}>rerender</button>
          {/* 每次渲染都是新的 menuBadges 对象，值不变 */}
          <AppShell app={{ name: 'Demo', logo: null, accountHref: '/account' }} menu={MENU} pathname="/" onNavigate={() => {}} version="1" menuBadges={{ admin: 3 }}>content</AppShell>
        </>
      );
    }
    renderUI(<OrgScopeProvider><Harness /></OrgScopeProvider>);
    await ready();
    const before = navItemsLog.length;
    act(() => screen.getByText('rerender').click());
    act(() => screen.getByText('rerender').click());
    await waitFor(() => expect(navItemsLog.length).toBeGreaterThan(before));
    const adminRefs = new Set(navItemsLog.map((items) => items.find((i) => (i as { key: string }).key === 'admin')));
    expect(adminRefs.size).toBe(1);
  });
});

describe('AppShell 窄屏', () => {
  it('⌘B 在窄屏打开 / 关闭抽屉', async () => {
    const restore = mockNarrow(true);
    try {
      const { props } = shell();
      renderUI(<OrgScopeProvider><AppShell {...props} /></OrgScopeProvider>);
      await screen.findByText('content');
      await waitFor(() => expect(screen.getByRole('button', { name: '打开菜单' })).toBeTruthy());
      fireEvent.keyDown(window, { key: 'b', metaKey: true });
      expect(await screen.findByRole('dialog', { name: '导航菜单' })).toBeTruthy();
      fireEvent.keyDown(window, { key: 'b', metaKey: true });
      await waitFor(() => expect(document.querySelector('.ant-drawer-open')).toBeNull());
    } finally { restore(); }
  });

  it('< 768px：侧栏不在布局中，顶栏出现菜单按钮；打开抽屉，点菜单项后关闭并 onNavigate', async () => {
    const restore = mockNarrow(true);
    try {
      const { props, onNavigate } = shell();
      renderUI(<OrgScopeProvider><AppShell {...props} /></OrgScopeProvider>);
      await screen.findByText('content');
      await waitFor(() => expect(screen.queryByRole('navigation', { name: '主导航' })).toBeNull());
      expect(document.querySelector('.ant-layout-sider')).toBeNull();
      expect(screen.queryByRole('button', { name: '收起侧栏' })).toBeNull();
      const menuBtn = screen.getByRole('button', { name: '打开菜单' });
      expect(menuBtn.getAttribute('aria-haspopup')).toBe('dialog');
      expect(menuBtn.getAttribute('aria-expanded')).toBe('false');
      expect(menuBtn.hasAttribute('aria-controls')).toBe(false);
      await userEvent.click(menuBtn);
      const dialog = await screen.findByRole('dialog', { name: '导航菜单' });
      expect(menuBtn.getAttribute('aria-expanded')).toBe('true');
      const item = within(dialog).getByTestId('nav-admin');
      expect(item.textContent).toBe('管理');
      act(() => item.click());
      expect(onNavigate).toHaveBeenCalledWith('/admin');
      await waitFor(() => expect(document.querySelector('.ant-drawer-open')).toBeNull());
    } finally { restore(); }
  });
});

function CurrentOrg() {
  const { current } = useOrgScope();
  return <span data-testid="current">{current?.name ?? 'none'}</span>;
}

describe('OrgSwitcher', () => {
  it('0 个组织：显示 app logo 与名称', async () => {
    const { props } = shell();
    renderUI(<OrgScopeProvider><AppShell {...props} /></OrgScopeProvider>, { me: ME_NO_ORG });
    await ready();
    expect(screen.getByTestId('app-logo')).toBeTruthy();
    expect(within(nav().parentElement!).getByText('Demo')).toBeTruthy();
  });

  it('外壳之外且 0 个组织：不崩溃', async () => {
    renderUI(<OrgScopeProvider><OrgSwitcher /><span>ok</span></OrgScopeProvider>, { me: ME_NO_ORG });
    expect(await screen.findByText('ok')).toBeTruthy();
  });

  it('1 个组织：静态标识，无下拉、不可点击', async () => {
    renderUI(<OrgScopeProvider><OrgSwitcher /></OrgScopeProvider>, { me: ME_ONE_ORG });
    const name = await screen.findByText('Acme');
    expect(name.closest('button')).toBeNull();
    expect(document.querySelector('[aria-haspopup]')).toBeNull();
  });

  it('多个组织：下拉显示 logo / 名称 / 角色，当前项打勾；选中后切换', async () => {
    const user = userEvent.setup();
    renderUI(<OrgScopeProvider><OrgSwitcher /><CurrentOrg /></OrgScopeProvider>, { me: ME_ROLES });
    const trigger = await screen.findByRole('button', { name: /切换组织/ });
    expect(trigger.getAttribute('aria-haspopup')).toBe('menu');
    await user.click(trigger);
    const items = await screen.findAllByRole('menuitem');
    expect(items).toHaveLength(2);
    expect(within(items[0]!).getByText('Acme')).toBeTruthy();
    expect(within(items[0]!).getByText('所有者')).toBeTruthy();
    expect(within(items[1]!).getByText('成员')).toBeTruthy();
    expect(within(items[0]!).getByLabelText('当前组织')).toBeTruthy();
    expect(within(items[1]!).queryByLabelText('当前组织')).toBeNull();
    expect(items[1]!.querySelector('[aria-hidden="true"], img')).toBeTruthy();
    await user.click(within(items[1]!).getByText('Beta'));
    await waitFor(() => expect(screen.getByTestId('current').textContent).toBe('Beta'));
  });

  it('超过 6 个组织出现搜索框并可过滤；≤ 6 个没有搜索框', async () => {
    const user = userEvent.setup();
    const r = renderUI(<OrgScopeProvider><OrgSwitcher /></OrgScopeProvider>, { me: ME_ROLES });
    await user.click(await screen.findByRole('button', { name: /切换组织/ }));
    await screen.findAllByRole('menuitem');
    expect(screen.queryByRole('searchbox')).toBeNull();
    expect(screen.queryByPlaceholderText('搜索组织')).toBeNull();
    r.unmount();
    renderUI(<OrgScopeProvider><OrgSwitcher /></OrgScopeProvider>, { me: ME_MANY });
    await user.click(await screen.findByRole('button', { name: /切换组织/ }));
    expect(await screen.findAllByRole('menuitem')).toHaveLength(8);
    await user.type(await screen.findByPlaceholderText('搜索组织'), 'special'); // 搜索框按需加载
    await waitFor(() => expect(screen.getAllByRole('menuitem')).toHaveLength(1));
    expect(screen.getByText('Org F Special')).toBeTruthy();
    // 方向键不被搜索框吞掉（交给菜单键盘导航）；字符键不冒泡
    const input = screen.getByPlaceholderText('搜索组织');
    const outer = vi.fn();
    window.addEventListener('keydown', outer);
    fireEvent.keyDown(input, { key: 'a' });
    expect(outer).not.toHaveBeenCalled();
    fireEvent.keyDown(input, { key: 'ArrowDown' });
    expect(outer).toHaveBeenCalledTimes(1);
    window.removeEventListener('keydown', outer);
    await user.clear(screen.getByPlaceholderText('搜索组织'));
    await user.type(screen.getByPlaceholderText('搜索组织'), 'zzz');
    expect(await screen.findByText('没有匹配的组织')).toBeTruthy();
  });

  it('搜索框中按 Esc 关闭下拉', async () => {
    const user = userEvent.setup();
    renderUI(<OrgScopeProvider><OrgSwitcher /></OrgScopeProvider>, { me: ME_MANY });
    const trigger = await screen.findByRole('button', { name: /切换组织/ });
    await user.click(trigger);
    await user.click(await screen.findByPlaceholderText('搜索组织'));
    await user.keyboard('{Escape}');
    await waitFor(() => expect(trigger.getAttribute('aria-expanded')).toBe('false'));
  });

  it('≤ 1 个组织 + onCreate：展开与收起都有"创建组织"图标按钮（0 个组织在外壳内同样有）', async () => {
    const user = userEvent.setup();
    const onCreate = vi.fn();
    const r = renderUI(<OrgScopeProvider><OrgSwitcher collapsed onCreate={onCreate} /></OrgScopeProvider>, { me: ME_ONE_ORG });
    await screen.findByRole('img', { name: 'Acme' });
    await user.click(screen.getByRole('button', { name: '创建组织' }));
    expect(onCreate).toHaveBeenCalledTimes(1);
    r.unmount();
    const { props } = shell({ orgSwitcher: { onCreate } });
    renderUI(<OrgScopeProvider><AppShell {...props} /></OrgScopeProvider>, { me: ME_NO_ORG });
    await ready();
    expect(screen.getByTestId('app-logo')).toBeTruthy();
    await user.click(screen.getByRole('button', { name: '创建组织' }));
    expect(onCreate).toHaveBeenCalledTimes(2);
    await user.click(screen.getByRole('button', { name: '收起侧栏' }));
    await screen.findByRole('button', { name: '展开侧栏' });
    await user.click(screen.getByRole('button', { name: '创建组织' }));
    expect(onCreate).toHaveBeenCalledTimes(3);
  });

  it('收起 + 单组织 + onCreate：侧栏顶部仍与顶栏同高（52），"创建组织"移到顶部区域之下', async () => {
    const user = userEvent.setup();
    const onCreate = vi.fn();
    const { props } = shell({ orgSwitcher: { onCreate } });
    const { container } = renderUI(<OrgScopeProvider><AppShell {...props} /></OrgScopeProvider>, { me: ME_ONE_ORG });
    await ready();
    await user.click(screen.getByRole('button', { name: '收起侧栏' }));
    await screen.findByRole('button', { name: '展开侧栏' });
    const header = container.querySelector('[data-glint-sider-header]') as HTMLElement;
    expect(header.style.height).toBe('52px');
    expect(header.contains(screen.getByRole('img', { name: 'Acme' }))).toBe(true);
    const create = screen.getByRole('button', { name: '创建组织' });
    expect(header.contains(create)).toBe(false);
    await user.click(create);
    expect(onCreate).toHaveBeenCalledTimes(1);
  });

  it('onCreate 存在才显示"创建组织"入口', async () => {
    const user = userEvent.setup();
    const r = renderUI(<OrgScopeProvider><OrgSwitcher /></OrgScopeProvider>);
    await user.click(await screen.findByRole('button', { name: /切换组织/ }));
    await screen.findAllByRole('menuitem');
    expect(screen.queryByText('创建组织')).toBeNull();
    r.unmount();
    const onCreate = vi.fn();
    const r2 = renderUI(<OrgScopeProvider><OrgSwitcher onCreate={onCreate} /></OrgScopeProvider>);
    await user.click(await screen.findByRole('button', { name: /切换组织/ }));
    await user.click(await screen.findByText('创建组织'));
    expect(onCreate).toHaveBeenCalledTimes(1);
    r2.unmount();
    // 单组织（无下拉）时，入口以独立按钮出现
    renderUI(<OrgScopeProvider><OrgSwitcher onCreate={onCreate} /></OrgScopeProvider>, { me: ME_ONE_ORG });
    await screen.findByText('Acme');
    await user.click(screen.getByRole('button', { name: '创建组织' }));
    expect(onCreate).toHaveBeenCalledTimes(2);
  });

  it('收起时只显示 logo（名称不可见，触发器以名称作可访问名）', async () => {
    renderUI(<OrgScopeProvider><OrgSwitcher collapsed /></OrgScopeProvider>);
    const trigger = await screen.findByRole('button', { name: /切换组织/ });
    expect(trigger.textContent).not.toContain('Acme');
  });
});

describe('AppShell 访客模式（guest）', () => {
  it('未登录且传 guest：侧栏底部显示"登录"链接；收起时为带名称的图标链接', async () => {
    const { props } = shell({ guest: { loginHref: '/auth/login?returnTo=%2Fcomponents' } });
    const r = renderUI(<AppShell {...props} />, { me: null });
    const link = await screen.findByRole('link', { name: /^登\s?录$/ });
    expect(link.getAttribute('href')).toBe('/auth/login?returnTo=%2Fcomponents');
    expect(screen.getByText('content')).toBeTruthy();
    r.unmount();
    localStorage.setItem('glint.shell', JSON.stringify({ collapsed: true }));
    renderUI(<AppShell {...props} />, { me: null });
    await waitFor(() => expect(screen.getByRole('link', { name: '登录' }).textContent).toBe(''));
  });

  it('已登录时即使传 guest 也显示用户菜单；未传 guest 时未登录不显示登录入口', async () => {
    const { props } = shell({ guest: { loginHref: '/auth/login' } });
    const r = renderUI(<AppShell {...props} />);
    await ready();
    expect(screen.queryByRole('link', { name: /^登\s?录$/ })).toBeNull();
    r.unmount();
    renderUI(<AppShell {...shell().props} />, { me: null });
    await screen.findByText('content');
    // 等 /auth/me 返回 401 后再断言
    await new Promise((res) => setTimeout(res, 50));
    expect(screen.queryByRole('link', { name: /^登\s?录$/ })).toBeNull();
  });

  it('认证服务出错（非 401）时，访客模式同样显示登录入口', async () => {
    const { props } = shell({ guest: { loginHref: '/auth/login' } });
    renderUI(<AppShell {...props} />, { meStatus: 503 });
    expect(await screen.findByRole('link', { name: /^登\s?录$/ })).toBeTruthy();
  });
});

describe('UserMenu', () => {
  function um(over: Partial<{ collapsed: boolean }> = {}, opts: Parameters<typeof renderUI>[1] = {}) {
    const onNavigate = vi.fn();
    renderUI(<UserMenu accountHref="/account" onNavigate={onNavigate} version="1.2.3" {...over} />, opts);
    return { onNavigate };
  }

  it('显示头像 / 姓名 / 邮箱；收起时只有头像', async () => {
    const r = renderUI(<UserMenu accountHref="/account" onNavigate={() => {}} version="1" />);
    expect(await screen.findByText('Alice')).toBeTruthy();
    expect(screen.getByText('alice@example.com')).toBeTruthy();
    expect(screen.getByText('A')).toBeTruthy();
    r.unmount();
    renderUI(<UserMenu collapsed accountHref="/account" onNavigate={() => {}} version="1" />);
    const trigger = await screen.findByRole('button', { name: 'Alice' });
    expect(trigger.textContent).toBe('A');
    expect(screen.queryByText('alice@example.com')).toBeNull();
  });

  it('下拉含账号设置、主题、语言、版本、退出；账号设置走 onNavigate；主题可切换', async () => {
    const user = userEvent.setup();
    const { onNavigate } = um();
    await user.click(await screen.findByRole('button', { name: /Alice/ }));
    expect(await screen.findByText('账号设置')).toBeTruthy();
    expect(screen.getByText('主题')).toBeTruthy();
    expect(screen.getByText('语言')).toBeTruthy();
    expect(screen.getByText('简体中文')).toBeTruthy();
    expect(screen.getByText('English')).toBeTruthy();
    expect(screen.getByText('版本 v1.2.3')).toBeTruthy();
    expect(screen.getByText(/^退出登录$/)).toBeTruthy();
    await user.click(screen.getByText('深色'));
    await waitFor(() => expect(document.documentElement.dataset.theme).toBe('dark'));
    await user.click(await screen.findByRole('button', { name: /Alice/ }));
    await user.click(await screen.findByText('账号设置'));
    expect(onNavigate).toHaveBeenCalledWith('/account');
  });

  it('退出失败：提示 logoutFailed，且不触发 onNavigate', async () => {
    const user = userEvent.setup();
    const { onNavigate } = um({}, { logoutStatus: 500 });
    await user.click(await screen.findByRole('button', { name: /Alice/ }));
    await user.click(await screen.findByText(/^退出登录$/));
    expect(await screen.findByText('退出失败，请重试')).toBeTruthy();
    expect(onNavigate).not.toHaveBeenCalled();
  });

  it('键盘可操作：聚焦后按 Enter 打开菜单', async () => {
    um();
    const trigger = await screen.findByRole('button', { name: /Alice/ });
    expect(trigger.getAttribute('aria-haspopup')).toBe('menu');
    act(() => trigger.focus());
    await userEvent.keyboard('{Enter}');
    expect(await screen.findByText(/^退出登录$/)).toBeTruthy();
  });
});
