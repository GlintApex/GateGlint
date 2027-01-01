import { describe, it, expect, vi, beforeEach } from 'vitest';
import { fireEvent, screen, waitFor, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { AppWindow, FolderKanban, Hammer, House, LayoutGrid, ScrollText, Settings, Undo2, Users } from 'lucide-react';
import { renderUI } from '../../test/render';
import { AppShell, type AppShellProps } from '../shell/AppShell';
import { defineRoutes } from './defineRoutes';
import { clearRouteLabelCache } from './useRoute';
import { ALL_SCOPES, availableRoutes, routeMenu } from './shellRoutes';
import { routeShortcuts } from './shortcuts';

type Ctx = { role: 'owner' | 'member' };
const isAdmin = (ctx: unknown): boolean => (ctx as Ctx | undefined)?.role === 'owner';

const ROUTES = defineRoutes([
  { id: 'overview', path: '/o/:org', label: '概览', icon: House, shortcut: 'g o' },
  { id: 'apps', path: '/o/:org/apps', label: '我的应用', icon: AppWindow, parent: 'overview', group: '工作台' },
  { id: 'members', path: '/o/:org/members', label: '成员', icon: Users, parent: 'overview', group: '组织', permission: isAdmin, shortcut: 'g m' },
  { id: 'member', path: '/o/:org/members/:userId', label: '成员详情', parent: 'members', resolveLabel: async (p) => `用户 ${p.userId}` },
  { id: 'memberApps', path: '/o/:org/members/:userId/apps', label: '应用开通', parent: 'member' },
  { id: 'audit', path: '/o/:org/audit', label: '审计', icon: ScrollText, parent: 'overview', group: '组织', permission: isAdmin },
  { id: 'hidden', path: '/o/:org/secret', label: '隐藏页', icon: ScrollText, parent: 'overview', group: '组织', menu: false },
  { id: 'settings', path: '/me/settings', label: '账号设置', icon: Settings, group: '账号' },
]);

const ModuleSwitcher = ({ params }: { params: Record<string, string> }) => <button type="button">切换 {params.slug}</button>;
// 模块级常量、不写 as const 也不标注类型：replaceLabel 放宽为 boolean 后仍须能赋给 crumbSwitchers（类型层面的守护）
const OBJ_SWITCHERS = {
  project: { component: ModuleSwitcher },
  projectNoReplace: { component: ModuleSwitcher, replaceLabel: false },
};

function shell(over: Partial<AppShellProps> = {}) {
  const onNavigate = vi.fn();
  const props: AppShellProps = {
    app: { name: 'Gate', logo: <span>L</span>, accountHref: '/account' },
    routes: ROUTES, routeContext: { role: 'owner' } satisfies Ctx,
    pathname: '/o/acme/members/u1', onNavigate, children: <div>content</div>, ...over,
  };
  return { props, onNavigate };
}

const nav = (): HTMLElement => screen.getByRole('navigation', { name: '主导航' });
const menuLabels = (): string[] => within(nav()).getAllByRole('link').map((a) => a.textContent ?? '');

beforeEach(() => { clearRouteLabelCache(); document.title = ''; });

describe('AppShell + routes', () => {
  it('菜单由路由表生成：按分组归并、参数由当前网址补全、详情页与 menu:false 不进菜单', async () => {
    const { props } = shell();
    renderUI(<AppShell {...props} />);
    await screen.findByText('content');
    expect(menuLabels()).toEqual(['概览', '我的应用', '成员', '审计', '账号设置']);
    expect(within(nav()).getByRole('link', { name: '成员' }).getAttribute('href')).toBe('/o/acme/members');
    expect(within(nav()).getByText('组织')).toBeTruthy();
    // 当前在成员详情下，菜单选中"成员"
    expect(within(nav()).getByRole('link', { name: '成员' }).closest('li')?.className).toMatch(/selected/);
  });

  it('权限过滤菜单（routeContext）', async () => {
    const { props } = shell({ routeContext: { role: 'member' } satisfies Ctx, pathname: '/o/acme' });
    renderUI(<AppShell {...props} />);
    await screen.findByText('content');
    expect(menuLabels()).toEqual(['概览', '我的应用', '账号设置']);
  });

  it('当前网址缺少参数时，需要该参数的路由不进菜单', async () => {
    const { props } = shell({ pathname: '/me/settings' });
    renderUI(<AppShell {...props} />);
    await screen.findByText('content');
    expect(menuLabels()).toEqual(['账号设置']);
  });

  it('defaultRouteParams 补全网址缺少的参数（网址中的参数优先）', async () => {
    const { props } = shell({ pathname: '/me/settings', defaultRouteParams: { org: 'beta' } });
    const r = renderUI(<AppShell {...props} />);
    await screen.findByText('content');
    expect(menuLabels()).toEqual(['概览', '我的应用', '成员', '审计', '账号设置']);
    expect(within(nav()).getByRole('link', { name: '成员' }).getAttribute('href')).toBe('/o/beta/members');
    r.unmount();
    renderUI(<AppShell {...shell({ pathname: '/o/acme', defaultRouteParams: { org: 'beta' } }).props} />);
    await screen.findByText('content');
    expect(within(nav()).getByRole('link', { name: '成员' }).getAttribute('href')).toBe('/o/acme/members');
  });

  it('顶栏面包屑由路由表生成：resolveLabel 解析实体名，末项 aria-current，点击走 onNavigate', async () => {
    const { props, onNavigate } = shell();
    renderUI(<AppShell {...props} />);
    const crumbs = await screen.findByRole('navigation', { name: '面包屑' });
    expect(within(crumbs).getAllByRole('link').map((a) => a.textContent)).toEqual(['概览', '成员']);
    const cur = await within(crumbs).findByText('用户 u1');
    expect(cur.getAttribute('aria-current')).toBe('page');
    await userEvent.click(within(crumbs).getByRole('link', { name: '成员' }));
    expect(onNavigate).toHaveBeenCalledWith('/o/acme/members');
  });

  it('显式 breadcrumbs 优先于路由表', async () => {
    const { props } = shell({ breadcrumbs: [{ label: '自定义' }] });
    renderUI(<AppShell {...props} />);
    const crumbs = screen.getByRole('navigation', { name: '面包屑' });
    expect(within(crumbs).getByText('自定义')).toBeTruthy();
    expect(within(crumbs).queryByText('概览')).toBeNull();
  });

  it('document.title = 当前 · 父级 … · 应用名（resolveLabel 解析后更新）', async () => {
    const { props } = shell();
    renderUI(<AppShell {...props} />);
    await waitFor(() => expect(document.title).toBe('用户 u1 · 成员 · 概览 · Gate'));
  });

  it('不传 routes 时不改 document.title', async () => {
    const { props } = shell({ routes: undefined, menu: [{ key: 'h', path: '/', label: '首页', icon: House }], pathname: '/' });
    document.title = 'orig';
    renderUI(<AppShell {...props} />);
    await screen.findByText('content');
    expect(document.title).toBe('orig');
  });

  it('⌘K 页面分组：收录所有可达路由（含非菜单项与可补全参数的详情页）及快捷键提示；无权限 / 缺参数的不收录', async () => {
    const { props, onNavigate } = shell({ routeContext: { role: 'member' } satisfies Ctx, pathname: '/o/acme/apps' });
    renderUI(<AppShell {...props} />);
    await screen.findByText('content');
    fireEvent.keyDown(window, { key: 'k', metaKey: true });
    await screen.findByRole('combobox');
    const options = (await screen.findAllByRole('option')).map((o) => o.textContent);
    expect(options).toEqual(expect.arrayContaining(['概览go', '我的应用', '隐藏页', '账号设置']));
    expect(options.some((o) => o?.startsWith('成员'))).toBe(false);
    expect(options.some((o) => o?.startsWith('审计'))).toBe(false);
    expect(options.some((o) => o?.startsWith('应用开通'))).toBe(false);
    await userEvent.click(screen.getByRole('option', { name: /隐藏页/ }));
    expect(onNavigate).toHaveBeenCalledWith('/o/acme/secret');
  });

  it('⌘K：管理员在成员详情页时收录成员与当前详情（带快捷键 g m）', async () => {
    const { props } = shell();
    renderUI(<AppShell {...props} />);
    await screen.findByText('content');
    fireEvent.keyDown(window, { key: 'k', metaKey: true });
    await screen.findByRole('combobox');
    const member = await screen.findByRole('option', { name: /^成员/ });
    expect(within(member).getByText('g').tagName).toBe('KBD');
    expect(within(member).getByText('m').tagName).toBe('KBD');
    await waitFor(() => expect(screen.getByRole('option', { name: '用户 u1' })).toBeTruthy());
  });

  it('⌘K 也受 visibleMenuKeys 约束（键 = 路由 id）', async () => {
    const { props } = shell({ pathname: '/o/acme', visibleMenuKeys: ['overview', 'apps'] });
    renderUI(<AppShell {...props} />);
    await screen.findByText('content');
    expect(menuLabels()).toEqual(['概览', '我的应用']);
    fireEvent.keyDown(window, { key: 'k', metaKey: true });
    await screen.findByRole('combobox');
    const options = (await screen.findAllByRole('option')).map((o) => o.textContent);
    expect(options.some((o) => o?.startsWith('成员'))).toBe(false);
    expect(options.some((o) => o?.startsWith('账号设置'))).toBe(false);
    expect(options).toEqual(expect.arrayContaining(['概览go', '我的应用']));
  });

  it('未声明 permission 的子路由继承父路由的权限（成员 → 成员详情 → 应用开通）', async () => {
    const { props } = shell({ routeContext: { role: 'member' } satisfies Ctx, pathname: '/o/acme/members/u1/apps' });
    renderUI(<AppShell {...props} />);
    await screen.findByText('content');
    fireEvent.keyDown(window, { key: 'k', metaKey: true });
    await screen.findByRole('combobox');
    const options = (await screen.findAllByRole('option')).map((o) => o.textContent);
    expect(options.some((o) => o?.startsWith('应用开通') || o?.startsWith('u1') || o?.startsWith('用户'))).toBe(false);
  });

  it('document.title 等 resolveLabel 解析完成后才写入（不写入 ID 占位）', async () => {
    let resolve!: (v: string) => void;
    const routes = defineRoutes([
      { id: 'home', path: '/', label: '首页', icon: House },
      { id: 'u', path: '/u/:id', label: '用户', parent: 'home', resolveLabel: () => new Promise<string>((r) => { resolve = r; }) },
    ]);
    const { props } = shell({ routes, pathname: '/u/42' });
    document.title = 'orig';
    renderUI(<AppShell {...props} />);
    await screen.findByText('content');
    expect(document.title).toBe('orig');
    resolve('Alice');
    await waitFor(() => expect(document.title).toBe('Alice · 首页 · Gate'));
  });
});

// 两层（作用域）导航：组织层（未声明 scope）与项目层（scope: 'project'）
const SCOPED = defineRoutes([
  { id: 'projects', path: '/', label: '项目', icon: FolderKanban, shortcut: 'g p' },
  { id: 'orgMembers', path: '/members', label: '组织成员', icon: Users, parent: 'projects', group: '组织', shortcut: 'g m' },
  { id: 'project', path: '/p/:slug', label: '项目概览', icon: LayoutGrid, parent: 'projects', scope: 'project', shortcut: 'g o' },
  { id: 'builds', path: '/p/:slug/builds', label: '构建', icon: Hammer, parent: 'project', group: '项目', shortcut: 'g b' },
  { id: 'build', path: '/p/:slug/builds/:id', label: '构建详情', parent: 'builds' },
  // R1：不同作用域允许相同快捷键
  { id: 'projectMembers', path: '/p/:slug/members', label: '项目成员', icon: Users, parent: 'project', group: '项目', shortcut: 'g m' },
]);
const BACK = { project: { href: '/', label: '返回项目列表' } };

const scopedShell = (over: Partial<AppShellProps> = {}) => shell({ routes: SCOPED, routeContext: undefined, scopeBackLinks: BACK, ...over });
const openPalette = async (): Promise<(string | null)[]> => {
  fireEvent.keyDown(window, { key: 'k', metaKey: true });
  await screen.findByRole('combobox');
  return (await screen.findAllByRole('option')).map((o) => o.textContent);
};
const key = (k: string): void => { fireEvent.keyDown(document.body, { key: k }); };

describe('AppShell + routes：作用域（两层导航）', () => {
  it('组织层：菜单不含项目层路由（即使参数可由 defaultRouteParams 补全），不渲染返回项', async () => {
    const { props } = scopedShell({ pathname: '/members', defaultRouteParams: { slug: 'alpha' } });
    renderUI(<AppShell {...props} />);
    await screen.findByText('content');
    expect(menuLabels()).toEqual(['项目', '组织成员']);
    expect(within(nav()).queryByText('返回项目列表')).toBeNull();
  });

  it('项目层：菜单只含项目层路由（作用域内顶层路由也进菜单），返回项在最顶部（默认 ArrowLeft 图标）', async () => {
    const { props, onNavigate } = scopedShell({ pathname: '/p/alpha/builds/7' });
    renderUI(<AppShell {...props} />);
    await screen.findByText('content');
    expect(menuLabels()).toEqual(['返回项目列表', '项目概览', '构建', '项目成员']);
    const back = within(nav()).getByRole('link', { name: '返回项目列表' });
    expect(back.getAttribute('href')).toBe('/');
    expect(back.closest('li')?.querySelector('svg')?.getAttribute('class')).toMatch(/lucide-arrow-left/);
    // 选中项仍是当前路由对应的菜单项（返回项不参与选中）
    expect(within(nav()).getByRole('link', { name: '构建' }).closest('li')?.className).toMatch(/selected/);
    expect(back.closest('li')?.className).not.toMatch(/selected/);
    expect(within(nav()).getByRole('link', { name: '项目成员' }).getAttribute('href')).toBe('/p/alpha/members');
    await userEvent.click(back);
    expect(onNavigate).toHaveBeenCalledWith('/');
  });

  it('返回项可自定义图标；不受 visibleMenuKeys 约束', async () => {
    const { props } = scopedShell({
      pathname: '/p/alpha', visibleMenuKeys: ['builds'],
      scopeBackLinks: { project: { href: '/', label: '返回项目列表', icon: Undo2 } },
    });
    renderUI(<AppShell {...props} />);
    await screen.findByText('content');
    expect(menuLabels()).toEqual(['返回项目列表', '构建']);
    const back = within(nav()).getByRole('link', { name: '返回项目列表' });
    expect(back.closest('li')?.querySelector('svg')?.getAttribute('class')).toMatch(/lucide-undo-2/);
  });

  it('R3：当前路径未精确匹配时按最近的已知祖先定作用域（项目内 404 仍是项目菜单，g m 去项目成员）；完全未匹配 → 组织层', async () => {
    const { props, onNavigate } = scopedShell({ pathname: '/p/alpha/nope/x' });
    const r = renderUI(<AppShell {...props} />);
    await screen.findByText('content');
    expect(menuLabels()).toEqual(['返回项目列表', '项目概览', '构建', '项目成员']);
    await waitFor(() => { key('g'); key('m'); expect(onNavigate).toHaveBeenCalledWith('/p/alpha/members'); });
    r.unmount();
    // 根路由 '/' 是所有路径的祖先：完全不认识的路径落到组织层
    renderUI(<AppShell {...scopedShell({ pathname: '/nope/x', defaultRouteParams: { slug: 'alpha' } }).props} />);
    await screen.findByText('content');
    expect(menuLabels()).toEqual(['项目', '组织成员']);
  });

  it('菜单加载中（menuLoading）返回项仍然显示（不依赖菜单数据）', async () => {
    const { props } = scopedShell({ pathname: '/p/alpha/builds', menuLoading: true });
    renderUI(<AppShell {...props} />);
    await screen.findByText('content');
    expect(menuLabels()).toEqual(['返回项目列表']);
    expect(nav().querySelector('.ant-skeleton')).toBeTruthy();
  });

  it('⌘K：项目层只有项目层页面 + 返回项命令；组织层没有项目层页面与返回项', async () => {
    const { props, onNavigate } = scopedShell({ pathname: '/p/alpha/builds' });
    const r = renderUI(<AppShell {...props} />);
    await screen.findByText('content');
    let options = await openPalette();
    expect(options).toEqual(expect.arrayContaining(['返回项目列表', '项目概览go', '构建gb', '项目成员gm']));
    expect(options.some((o) => o?.startsWith('项目gp') || o?.startsWith('组织成员'))).toBe(false);
    await userEvent.click(screen.getByRole('option', { name: '返回项目列表' }));
    expect(onNavigate).toHaveBeenCalledWith('/');
    r.unmount();

    renderUI(<AppShell {...scopedShell({ pathname: '/', defaultRouteParams: { slug: 'alpha' } }).props} />);
    await screen.findByText('content');
    options = await openPalette();
    expect(options).toEqual(expect.arrayContaining(['项目gp', '组织成员gm']));
    expect(options.some((o) => o?.startsWith('项目概览') || o?.startsWith('构建') || o?.startsWith('项目成员') || o === '返回项目列表')).toBe(false);
  });

  it('快捷键按当前作用域过滤：同一 g m 在项目层去项目成员、在组织层去组织成员；组织层不触发项目层快捷键', async () => {
    const { props, onNavigate } = scopedShell({ pathname: '/p/alpha/builds' });
    const r = renderUI(<AppShell {...props} />);
    await screen.findByText('content');
    await waitFor(() => { key('g'); key('m'); expect(onNavigate).toHaveBeenCalledWith('/p/alpha/members'); });
    expect(onNavigate).toHaveBeenCalledTimes(1);
    r.unmount();

    const org = scopedShell({ pathname: '/', defaultRouteParams: { slug: 'alpha' } });
    renderUI(<AppShell {...org.props} />);
    await screen.findByText('content');
    await waitFor(() => { key('g'); key('m'); expect(org.onNavigate).toHaveBeenCalledWith('/members'); });
    key('g'); key('b');
    key('g'); key('o');
    expect(org.onNavigate).toHaveBeenCalledTimes(1);
  });

  it('面包屑仍按 parent 链生成，跨作用域（项目 › 项目概览 › 构建）', async () => {
    const { props } = scopedShell({ pathname: '/p/alpha/builds' });
    renderUI(<AppShell {...props} />);
    const crumbs = await screen.findByRole('navigation', { name: '面包屑' });
    expect(within(crumbs).getAllByRole('link').map((a) => a.textContent)).toEqual(['项目', '项目概览']);
    expect(within(crumbs).getByText('构建')).toBeTruthy();
  });

  it('useShortcuts / routeShortcuts（不用 AppShell 时）同样按作用域过滤（未精确匹配按最近祖先）', () => {
    const go = vi.fn();
    expect(routeShortcuts(SCOPED, '/p/alpha', go).map((b) => b.label)).toEqual(['项目概览', '构建', '项目成员']);
    expect(routeShortcuts(SCOPED, '/p/alpha/nope', go).map((b) => b.label)).toEqual(['项目概览', '构建', '项目成员']);
    expect(routeShortcuts(SCOPED, '/members', go).map((b) => b.label)).toEqual(['项目', '组织成员']);
  });
});

// R2：作用域入口路由 menu:false 时，其直接子路由视为作用域内顶层（与 App 的实际路由表同形）
const ENTRY_HIDDEN = defineRoutes([
  { id: 'projects', path: '/', label: '项目', icon: FolderKanban },
  { id: 'project', path: '/p/:slug', label: '项目概览', icon: LayoutGrid, parent: 'projects', scope: 'project', menu: false },
  { id: 'p-builds', path: '/p/:slug/builds', label: '构建', icon: Hammer, parent: 'project' },
  { id: 'p-build-new', path: '/p/:slug/builds/new', label: '新建构建', icon: Hammer, parent: 'p-builds', menu: false },
  { id: 'p-build', path: '/p/:slug/builds/:id', label: '构建详情', icon: Hammer, parent: 'p-builds', menu: false },
  { id: 'p-members', path: '/p/:slug/members', label: '成员', icon: Users, parent: 'project', group: '管理' },
  { id: 'p-tokens', path: '/p/:slug/tokens', label: '令牌', icon: ScrollText, parent: 'project', group: '管理' },
  { id: 'p-settings', path: '/p/:slug/settings', label: '设置', icon: Settings, parent: 'project', group: '管理' },
]);

describe('作用域：入口路由 menu:false（R2）', () => {
  it('入口的直接子路由（无 group）进菜单；menu:false 的不进菜单但在 ⌘K 中', async () => {
    const { props } = scopedShell({ routes: ENTRY_HIDDEN, pathname: '/p/alpha/builds/7' });
    renderUI(<AppShell {...props} />);
    await screen.findByText('content');
    expect(menuLabels()).toEqual(['返回项目列表', '构建', '成员', '令牌', '设置']);
    expect(within(nav()).getByRole('link', { name: '构建' }).closest('li')?.className).toMatch(/selected/);
    const options = await openPalette();
    expect(options).toEqual(expect.arrayContaining(['返回项目列表', '项目概览', '构建', '新建构建', '构建详情', '成员', '令牌', '设置']));
    expect(options).not.toContain('项目');
  });
  it('只对声明了 scope 的作用域生效：组织层根路由 menu:false 时其子路由（无 group）仍不进菜单（0.2.0 行为）', () => {
    const t = defineRoutes([
      { id: 'root', path: '/', label: '根', icon: House, menu: false },
      { id: 'child', path: '/c', label: '子', icon: House, parent: 'root' },
    ]);
    const all = availableRoutes(t, {}, undefined);
    expect(routeMenu(all, t)).toEqual([]);
    expect(routeMenu(all)).toEqual([]);
  });
});

describe('作用域：未声明任何 scope 的路由表与 0.2.0 一致（回归）', () => {
  it('availableRoutes：传当前作用域（undefined）与不传结果相同；ALL_SCOPES 等同不传', () => {
    for (const params of [{ org: 'acme', userId: 'u1' }, {}] as Record<string, string>[]) {
      const all = availableRoutes(ROUTES, params, { role: 'owner' });
      expect(availableRoutes(ROUTES, params, { role: 'owner' }, undefined)).toEqual(all);
      expect(availableRoutes(ROUTES, params, { role: 'owner' }, ALL_SCOPES)).toEqual(all);
      expect(routeMenu(all, ROUTES)).toEqual(routeMenu(all));
    }
  });
  it('availableRoutes 不传作用域时不过滤（供面包屑等使用）；传入时只取该作用域', () => {
    const params = { slug: 'alpha' };
    expect(availableRoutes(SCOPED, params, undefined).map((a) => a.route.id)).toEqual(['projects', 'orgMembers', 'project', 'builds', 'projectMembers']);
    expect(availableRoutes(SCOPED, params, undefined, undefined).map((a) => a.route.id)).toEqual(['projects', 'orgMembers']);
    expect(availableRoutes(SCOPED, params, undefined, 'project').map((a) => a.route.id)).toEqual(['project', 'builds', 'projectMembers']);
  });
  it('传 scopeBackLinks 但路由表无 scope：菜单与 ⌘K 不变（始终在组织层）', async () => {
    const { props } = shell({ pathname: '/o/acme', scopeBackLinks: { project: { href: '/', label: '返回' } } });
    renderUI(<AppShell {...props} />);
    await screen.findByText('content');
    expect(menuLabels()).toEqual(['概览', '我的应用', '成员', '审计', '账号设置']);
    const options = await openPalette();
    expect(options).not.toContain('返回');
  });

  it('crumbSwitchers：在对应路由的面包屑项后渲染切换器并收到当前 params；不传时无多余内容', async () => {
    const Switcher = ({ params }: { params: Record<string, string> }) => <button type="button">切换 {params.slug}</button>;
    const { props } = scopedShell({ pathname: '/p/alpha/builds', crumbSwitchers: { project: Switcher } });
    renderUI(<AppShell {...props} />);
    await screen.findByText('content');
    const crumbs = screen.getByRole('navigation', { name: '面包屑' });
    const btn = within(crumbs).getByRole('button', { name: '切换 alpha' });
    expect(btn.closest('a')).toBeNull();
    // 紧随项目一项（alpha 为回退名，resolveLabel 未声明时为路由 label）之后
    expect(within(crumbs).getByRole('link', { name: '项目概览' }).compareDocumentPosition(btn) & Node.DOCUMENT_POSITION_FOLLOWING).toBeTruthy();
  });

  it('crumbSwitchers 对象形式 replaceLabel：该节只有切换器、没有文字链接，分组名不变；原写法仍是文字链接 + 切换器', async () => {
    const Switcher = ({ params }: { params: Record<string, string> }) => <button type="button">切换 {params.slug}</button>;
    const r = renderUI(<AppShell {...scopedShell({ pathname: '/p/alpha/builds', crumbSwitchers: { project: { component: Switcher, replaceLabel: true } } }).props} />);
    await screen.findByText('content');
    let crumbs = screen.getByRole('navigation', { name: '面包屑' });
    expect(within(crumbs).queryByRole('link', { name: '项目概览' })).toBeNull();
    expect(within(crumbs).queryByText('项目概览')).toBeNull();
    const grp = within(crumbs).getByRole('group', { name: '项目概览' });
    expect(within(grp).getByRole('button', { name: '切换 alpha' })).toBeTruthy();
    r.unmount();
    renderUI(<AppShell {...scopedShell({ pathname: '/p/alpha/builds', crumbSwitchers: { project: Switcher } }).props} />);
    await screen.findByText('content');
    crumbs = screen.getByRole('navigation', { name: '面包屑' });
    expect(within(crumbs).getByRole('link', { name: '项目概览' })).toBeTruthy();
    expect(within(crumbs).getByRole('button', { name: '切换 alpha' })).toBeTruthy();
  });

  it('crumbSwitchers 对象形式不写 replaceLabel 或为 false：行为同直接给组件（文字链接 + 切换器）', async () => {
    for (const def of [OBJ_SWITCHERS.project, OBJ_SWITCHERS.projectNoReplace]) {
      const r = renderUI(<AppShell {...scopedShell({ pathname: '/p/alpha/builds', crumbSwitchers: { project: def } }).props} />);
      await screen.findByText('content');
      const crumbs = screen.getByRole('navigation', { name: '面包屑' });
      expect(within(crumbs).getByRole('link', { name: '项目概览' })).toBeTruthy();
      expect(within(crumbs).getByRole('button', { name: '切换 alpha' })).toBeTruthy();
      r.unmount();
    }
  });

  it('crumbSwitchers 未命中路由 id 或未传时不渲染任何切换器', async () => {
    const Switcher = () => <button type="button">不应出现</button>;
    const { props } = scopedShell({ pathname: '/p/alpha/builds', crumbSwitchers: { nope: Switcher } });
    renderUI(<AppShell {...props} />);
    await screen.findByText('content');
    expect(screen.queryByRole('button', { name: '不应出现' })).toBeNull();
  });
});
