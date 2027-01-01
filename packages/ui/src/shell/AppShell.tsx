import { lazy, Suspense, useCallback, useEffect, useId, useMemo, useRef, useState, type ComponentType, type ReactElement, type ReactNode } from 'react';
import { Layout } from 'antd';
import { useTranslations } from 'next-intl';
import { ArrowLeft, Info, type LucideIcon } from 'lucide-react';
import { LazyAboutDialog } from '../components/LazyAboutDialog';
import { resolveAbout, type AboutInfo } from '../components/versionInfo';
import { readStorage, writeStorage } from '../storage';
import { shellSize, space } from '../theme/tokens';
import { NotificationCenter, type NotificationCenterProps } from '../notifications/NotificationCenter';
import { useOrgScope } from '../scope/OrgScope';
import { CommandPalette } from './CommandPalette';
import { CommandProvider, useRegisterCommands, type Command, type ResourceSearch } from './commands';
import { ShellAppContext, isEditable } from './ShellContext';
import { Sidebar, menuSignature } from './Sidebar';
import { Topbar } from './Topbar';
import { useNarrow } from './useNarrow';
import { currentScope, resolveTrail, type RouteParams, type RouteTable } from '../nav/core';
import { useBreadcrumbTrail } from '../nav/useRoute';
import { availableRoutes, routeMenu, type AvailableRoute } from '../nav/shellRoutes';
import { pageTitle } from '../nav/titles';
import { guardedNavigate, useNavOverlayHost } from '../nav/guard';
import type { HelpOptions } from '../help/types';
import type { ShellHelpExtras } from '../help/ShellHelp';
import type { UserMenuItem } from './userMenuShared';

// 窄屏抽屉按需加载：桌面首屏不需要 antd Drawer（窄屏判断本就在挂载后才进行）
const NavDrawer = lazy(() => import('./NavDrawer').then((m) => ({ default: m.NavDrawer })));
// 路由表面包屑只在传 routes 时渲染：按需加载，不进未使用路由表的 App 的首屏
const Breadcrumbs = lazy(() => import('../nav/Breadcrumbs').then((m) => ({ default: m.Breadcrumbs })));
// 快捷键帮助 / 离开确认：触发时才加载
const NavOverlay = lazy(() => import('../nav/NavOverlay').then((m) => ({ default: m.NavOverlay })));
// 帮助入口（顶栏「?」、⌘K 命令与章节搜索、用户菜单项）：只在传 help 时按需加载
const ShellHelp = lazy(() => import('../help/ShellHelp').then((m) => ({ default: m.ShellHelp })));

/**
 * 面包屑切换器：直接给组件（渲染在该节文字之后），或 { component, replaceLabel? }。
 * replaceLabel 为 true 时取代该节文字（组件须自带可见名称）；不写或 false 时同直接给组件。
 */
export type CrumbSwitcher =
  | ComponentType<{ params: RouteParams }>
  | { component: ComponentType<{ params: RouteParams }>; replaceLabel?: boolean };

export interface ShellMenuItem { key: string; path: string; label: string; icon: LucideIcon; group?: string }
/** 某作用域的返回项（如项目层的"← 返回项目列表"）：label 已翻译；icon 默认 ArrowLeft */
export interface ScopeBackLink { href: string; label: string; icon?: LucideIcon }
export interface AppShellProps {
  /** logo 用于无组织时的侧栏顶部 */
  app: { name: string; logo: ReactNode; accountHref: string };
  /** 手写菜单；传 routes 时由路由表生成，忽略此项 */
  menu?: ShellMenuItem[];
  /**
   * 路由表（defineRoutes）：传入后菜单、面包屑、document.title、⌘K 的"页面"分组都由它生成。
   * 菜单 = 与当前路由同作用域（scope）、有 group 或（作用域内）顶层、menu !== false、参数可由当前网址补全、且通过 permission 的路由；按分组归并。
   * ⌘K 页面命令与 'g' 快捷键同样只取当前作用域的路由；未声明任何 scope 的路由表全部属于组织层，行为不变。
   * 显式传 breadcrumbs 时仍以 breadcrumbs 为准。
   */
  routes?: RouteTable;
  /** 传给各路由 permission(ctx) 的上下文（如当前角色） */
  routeContext?: unknown;
  /**
   * 各作用域（路由 scope）的返回项，键为 scope：当前路由处于该作用域时，侧栏菜单最顶部渲染返回项、⌘K 中有同名命令；
   * 组织层（未声明 scope）不渲染。返回项不进路由表（返回目标通常就是已有路由的 path），不受 visibleMenuKeys 约束。
   */
  scopeBackLinks?: Record<string, ScopeBackLink>;
  /**
   * 当前网址补不全的参数默认值（如不在 /o/:org 下时用最近的组织补 :org），只用于菜单、⌘K 与快捷键；
   * 网址中已有的参数优先。面包屑与标题不受影响。
   */
  defaultRouteParams?: RouteParams;
  visibleMenuKeys?: readonly string[] | null;
  menuLoading?: boolean;
  /** 当前路径，不含 locale 前缀（即 next-intl 的 usePathname() 结果）；带前缀时路由表匹配不到任何路由 */
  pathname: string;
  onNavigate: (path: string) => void;
  breadcrumbs?: { label: string; path?: string }[];
  /**
   * ⌘K 资源搜索（成员、组织、应用…）：输入后防抖 200ms 调用，查询变化 / 面板关闭时 signal 中止；
   * 结果按 group 分组显示在页面与命令之后，选中后以 href 调用 onNavigate。
   */
  search?: ResourceSearch;
  /** 顶栏附加内容（通知请用 notifications，这里放其它内容） */
  topbarExtra?: ReactNode;
  /**
   * 面包屑切换器：key 为路由 id，值为组件（收到该层的 params）；渲染在对应面包屑项之后（链接之外），
   * 如 `{ project: ProjectSwitcher }`。仅对由 routes 生成的面包屑生效（显式传 breadcrumbs 时忽略）。
   * 值写成 `{ component: ProjectSwitcher, replaceLabel: true }` 时该节不再渲染文字链接，由切换器取代（窄屏同理）；
   * 切换器须自带可见名称，该节的可访问分组名（role=group 的 aria-label）不变。
   * 被取代的节不是当前页时，原文字链接「回到该层」的作用随之消失，须由切换器承担（如下拉里提供回到该层的入口）。
   */
  crumbSwitchers?: Record<string, CrumbSwitcher>;
  /**
   * 菜单项徽标（待办数）：key = 菜单项 key（routes 模式即路由 id）；值 ≤0 / 缺失 / 非有限数不显示，>99 显示 99+。
   * 展开态在文字右侧显示数字，收起态在图标上显示圆点；读屏读「<名称>，N 条待办」。作用域返回项（scope-back:*）忽略。
   * 可每次渲染内联新建：按"菜单内各项的数值"做签名，值不变不重建菜单；不影响 ⌘K 命令。
   */
  menuBadges?: Readonly<Record<string, number>>;
  /** 传入时顶栏显示通知铃铛（NotificationCenter） */
  notifications?: NotificationCenterProps;
  /** 不传 onCreate 则无"创建组织" */
  orgSwitcher?: { onCreate?: () => void };
  /**
   * 版本与构建信息（推荐）：侧栏用户菜单下方显示版本徽标，用户菜单与命令面板有「关于」入口，点击打开关于对话框。
   * 构建信息由 App 在构建期注入（NEXT_PUBLIC_*）；extra 可放额外信息行（如 Gate 服务端版本）。
   */
  about?: AboutInfo;
  /** 旧属性，等价于 about={{ version, buildTime }}；同时传入 about 时以 about 为准 */
  version?: string;
  /** 旧属性，见 version */
  buildTime?: string;
  /**
   * 帮助与版本更新说明（@glintapex/ui/help）：传入后顶栏出现「?」（帮助中心、版本更新说明带小红点、快捷键、关于），
   * 用户菜单加「帮助中心」「版本更新说明」，⌘K 有对应命令并可搜索手册章节，关于对话框显示手册版本；
   * 外壳内的 HelpCenter / ChangelogPage / HelpLink / HelpDrawer 不需要再包 HelpProvider。数据由 glint-help 生成。
   */
  help?: HelpOptions;
  /** 用户菜单（左下角与右上角头像下拉）的自定义项，插在「账号设置」之后；点击 onNavigate(path) */
  userMenuItems?: readonly UserMenuItem[];
  /** 收起状态持久化键，默认 'glint.shell'（建议带应用前缀） */
  storageKey?: string;
  /** 访客模式：外壳不包 AuthGate 时传入；未登录（或认证服务出错）时侧栏底部以"登录"链接代替用户菜单 */
  guest?: { loginHref: string };
  /**
   * 内容区内边距（space[4] = 24），默认 true。整页自绘（如全屏编辑器）时传 false。
   * App 不要再在页面外包一层内边距。
   */
  contentPadding?: boolean;
  /** 用户菜单的语言列表（与 createGlintRouting 的 locales 一致），默认 ['zh', 'en'] */
  locales?: readonly string[];
  /**
   * 把菜单 / 面包屑 / 账号设置的 path 转成链接 href（如加 locale 前缀）。
   * 只影响 <a href>（修饰键新标签页打开时直达，不经 middleware 再重定向）；onNavigate 仍收到原始 path。默认原样。
   */
  hrefOf?: (path: string) => string;
  children: ReactNode;
}

const identity = (path: string): string => path;
const NO_MENU: ShellMenuItem[] = [];
/** 未传 routes 时 hook 仍需一张表（空表：无面包屑、无页面命令）；不经 defineRoutes，避免把校验代码带进首屏 */
const EMPTY_ROUTES: RouteTable = Object.freeze({ routes: [], byId: new Map(), matchers: [] });

/** 当前路径对应的菜单项：按路径段前缀最长匹配（`/admin` 匹配 `/admin/users`，不匹配 `/administrator`；`/` 仅精确匹配） */
export function activeMenuKey(menu: ShellMenuItem[], pathname: string): string | null {
  let best: ShellMenuItem | null = null;
  for (const m of menu) {
    const hit = m.path === '/'
      ? pathname === '/'
      : pathname === m.path || pathname.startsWith(m.path.endsWith('/') ? m.path : `${m.path}/`);
    if (hit && (!best || m.path.length > best.path.length)) best = m;
  }
  return best ? best.key : null;
}

function readCollapsed(key: string): boolean {
  try { return (JSON.parse(readStorage(key) ?? 'null') as { collapsed?: unknown } | null)?.collapsed === true; } catch { return false; }
}

/** 命令面板的默认命令：（作用域返回项 +）可见菜单项 + （多组织时）切换到某组织；null 渲染 */
function DefaultCommands(p: { menu: ShellMenuItem[]; back?: ShellMenuItem | null; pages?: AvailableRoute[] | null; visibleMenuKeys?: readonly string[] | null; menuLoading?: boolean; onNavigate: (path: string) => void; onOpenAbout?: () => void }): null {
  const t = useTranslations('glint.palette');
  const { orgs, current, setCurrent } = useOrgScope();
  // onNavigate 常是内联函数，放 ref 避免每次渲染都重新注册
  const nav = useRef(p.onNavigate);
  nav.current = p.onNavigate;
  // 传 routes 时：页面命令来自全部可达路由（含非菜单项），不再用菜单生成
  const pages = p.pages ?? null;
  const pageItems = pages?.map((a) => ({ key: a.route.id, path: a.href, label: a.label, icon: a.route.icon as LucideIcon, group: a.route.group }));
  const back = p.back ?? null;
  const backSig = back ? menuSignature([back]) : '';
  const backRef = useRef(back);
  backRef.current = back;
  const sig = pageItems
    ? `pages\n${menuSignature(pageItems)}\n${pages!.map((a) => a.route.shortcut ?? '').join('|')}`
    : menuSignature(p.menu);
  const pagesRef = useRef(pages);
  pagesRef.current = pages;
  const visibleSig = p.visibleMenuKeys ? p.visibleMenuKeys.join('\n') : null;
  const orgSig = `${current?.id ?? ''}\n${orgs.map((o) => `${o.id}|${o.name}`).join('\n')}`;
  const loading = p.menuLoading === true;
  const hasAbout = p.onOpenAbout !== undefined;
  const openAbout = useRef(p.onOpenAbout);
  openAbout.current = p.onOpenAbout;

  const cmds = useMemo<Command[]>(() => {
    const visible = visibleSig === null ? null : new Set(visibleSig.split('\n'));
    // 菜单加载中时可见项尚未确定，不注册菜单命令
    const routePages = pagesRef.current;
    const out: Command[] = routePages
      ? (loading ? [] : routePages).filter((a) => !visible || visible.has(a.route.id)).map((a) => ({
        id: `route:${a.route.id}`, label: a.label, group: t('groupNavigate'), icon: a.route.icon, shortcut: a.route.shortcut,
        keywords: a.route.group ? [a.route.group] : undefined, run: () => nav.current(a.href),
      }))
      : (loading ? [] : p.menu)
        .filter((m) => !visible || visible.has(m.key))
        .map((m) => ({ id: `nav:${m.key}`, label: m.label, group: t('groupNavigate'), icon: m.icon, keywords: m.group ? [m.group] : undefined, run: () => nav.current(m.path) }));
    // 作用域返回项排在页面命令最前（与侧栏一致），不受 visibleMenuKeys / menuLoading 约束
    const b = backRef.current;
    if (b) out.unshift({ id: `nav:${b.key}`, label: b.label, group: t('groupNavigate'), icon: b.icon, run: () => nav.current(b.path) });
    if (orgs.length > 1) {
      // 当前组织不出现在切换列表里
      for (const o of orgs) if (o.id !== current?.id) out.push({ id: `org:${o.id}`, label: t('switchToOrg', { name: o.name }), group: t('groupOrg'), keywords: [o.name], run: () => setCurrent(o.id) });
    }
    if (hasAbout) out.push({ id: 'app:about', label: t('about'), group: t('groupApp'), icon: Info, keywords: ['about', 'version', '版本', '关于'], run: () => openAbout.current?.() });
    return out;
  // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [sig, backSig, visibleSig, orgSig, loading, hasAbout, setCurrent, t]);

  useRegisterCommands(cmds, [cmds]);
  return null;
}

/**
 * 全 Glint 共用外壳（antd Layout / Menu / Dropdown / Drawer 自研）：
 * - 侧栏承载一切：顶部组织切换器、中部菜单、底部用户菜单；顶栏放收起按钮、面包屑、附加内容、主题切换；
 * - 收起：只剩图标 + 悬停提示，状态持久化到 storageKey，⌘B / Ctrl+B 切换；
 * - 窄屏（< 768px）：侧栏改为左侧抽屉，顶栏出现菜单按钮；
 * - 菜单项是真实链接（href），普通点击走 onNavigate，修饰键点击交给浏览器；
 * - 菜单按签名 memo：按角色过滤请用 visibleMenuKeys，不要增删 menu 项。
 */
export function AppShell(p: AppShellProps): ReactElement {
  const t = useTranslations('glint.shell');
  const narrow = useNarrow();
  const storageKey = p.storageKey ?? 'glint.shell';
  const [collapsed, setCollapsed] = useState(false);
  const [drawerOpen, setDrawerOpen] = useState(false);
  const navId = useId();

  // 外壳内的全部导航都经过未保存守卫（useUnsavedChangesGuard）；onNavigate 常是内联函数，放 ref 保持 nav 稳定
  const navRef = useRef(p.onNavigate);
  navRef.current = p.onNavigate;
  const nav = useCallback((path: string) => guardedNavigate(navRef.current, path), []);
  const overlay = useNavOverlayHost();

  // 路由表：面包屑（含 resolveLabel）、可达路由（菜单与 ⌘K）、浏览器标题
  const routes = p.routes ?? EMPTY_ROUTES;
  const trail = useBreadcrumbTrail(routes, p.pathname);
  // 面包屑切换器：trail 与 resolveTrail 的层一一对应，按路由 id 取组件、传该层 params
  const crumbSwitcherNodes = useMemo(() => {
    if (!p.crumbSwitchers || !p.routes) return undefined;
    const nodes: Record<number, ReactNode> = {};
    const replace: number[] = [];
    resolveTrail(p.routes, p.pathname).entries.forEach((e, i) => {
      const def = p.crumbSwitchers![e.route.id];
      if (!def) return;
      // 对象形式以 component 属性判别：memo / forwardRef 组件本身也是对象（typeof 为 'object'），但没有 component 属性
      const isObj = 'component' in def;
      const C = isObj ? def.component : def;
      nodes[i] = <C params={e.params} />;
      if (isObj && def.replaceLabel === true) replace.push(i);
    });
    return { nodes, replace };
  }, [p.crumbSwitchers, p.routes, p.pathname]);
  const defaultSig = JSON.stringify(p.defaultRouteParams ?? {});
  const routeParams = useMemo(
    () => ({ ...p.defaultRouteParams, ...resolveTrail(routes, p.pathname).params }),
    // eslint-disable-next-line react-hooks/exhaustive-deps
    [routes, p.pathname, defaultSig],
  );
  // 当前作用域 = 当前路由（未精确匹配时为最近的已知祖先，与面包屑一致）的 routeScope，都不匹配为组织层；
  // 菜单、⌘K 页面命令、快捷键只取该作用域的路由
  const scope = useMemo(() => (p.routes ? currentScope(p.routes, p.pathname) : undefined), [p.routes, p.pathname]);
  // trail 参与计算：resolveLabel 解析完成后页面命令的名称随之更新
  const pages = useMemo(
    () => (p.routes ? availableRoutes(p.routes, routeParams, p.routeContext, scope) : null),
    [p.routes, routeParams, p.routeContext, scope, trail],
  );
  const menu = useMemo(() => (pages ? routeMenu(pages, p.routes) as ShellMenuItem[] : p.menu ?? NO_MENU), [pages, p.routes, p.menu]);
  // 作用域返回项（侧栏菜单最顶部 + ⌘K 命令）；组织层不渲染
  const backDef = p.routes && scope !== undefined ? p.scopeBackLinks?.[scope] : undefined;
  const backSig = backDef ? `${scope}|${backDef.href}|${backDef.label}` : '';
  const backIcon = backDef?.icon ?? ArrowLeft;
  const back = useMemo<ShellMenuItem | null>(
    () => (backDef ? { key: `scope-back:${scope}`, path: backDef.href, label: backDef.label, icon: backIcon } : null),
    // eslint-disable-next-line react-hooks/exhaustive-deps
    [backSig, backIcon],
  );
  const sideMenu = useMemo(() => (back ? [back, ...menu] : menu), [back, menu]);
  const sideVisible = useMemo(
    () => (back && p.visibleMenuKeys ? [back.key, ...p.visibleMenuKeys] : p.visibleMenuKeys),
    [back, p.visibleMenuKeys],
  );
  // 只在路由表模式下设置，且等 resolveLabel 全部解析完成后才写一次，避免与 Next metadata 的标题来回覆盖
  const title = p.routes && trail.length && !trail.some((b) => b.loading) ? pageTitle(trail, p.app.name) : null;
  useEffect(() => { if (title !== null) document.title = title; }, [title]);

  const sig = menuSignature(menu);
  const sideSig = menuSignature(sideMenu);

  // 快捷键（路由表 shortcut 的 'g x' 序列与 '?' 帮助）：挂载后按需加载监听代码，不进首屏；
  // 该块加载后在空闲时预加载 ListPageNav / DetailPageNav，首次软导航进入列表 / 详情页时不再整体替换
  const keysCtx = useRef({ pages, visible: p.visibleMenuKeys, loading: p.menuLoading, nav });
  keysCtx.current = { pages, visible: p.visibleMenuKeys, loading: p.menuLoading, nav };
  useEffect(() => {
    let off: (() => void) | undefined;
    let alive = true;
    // 同一懒加载块里还会在空闲时预加载 ListPage / DetailPage 的网址能力（见 bindShellShortcuts）
    import('../nav/shortcuts').then((m) => { if (alive) off = m.bindShellShortcuts(keysCtx); }, () => {});
    return () => { alive = false; off?.(); };
  }, []);

  // 挂载后才读存储，避免水合分叉
  useEffect(() => { setCollapsed(readCollapsed(storageKey)); }, [storageKey]);
  useEffect(() => { if (!narrow) setDrawerOpen(false); }, [narrow]);

  // 运行时兜底校验：菜单项必须带 lucide 图标（收起后只剩图标）
  useEffect(() => {
    for (const m of sideMenu) {
      if (typeof m.icon !== 'function' && (typeof m.icon !== 'object' || m.icon === null)) {
        console.error(`[AppShell] 菜单项 "${m.key}" 缺少 icon（必须为 lucide-react 图标）`);
      }
    }
  // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [sideSig]);

  const toggle = useCallback(() => {
    if (narrow) { setDrawerOpen((o) => !o); return; }
    const next = !collapsed;
    setCollapsed(next);
    writeStorage(storageKey, JSON.stringify({ collapsed: next }));
  }, [narrow, collapsed, storageKey]);

  useEffect(() => {
    const onKey = (e: KeyboardEvent): void => {
      if (!(e.metaKey || e.ctrlKey) || e.altKey || e.shiftKey || (e.key ?? '').toLowerCase() !== 'b') return;
      // 按住不放产生的重复事件不连续切换
      if (e.repeat) return;
      if (isEditable(e.target)) return;
      e.preventDefault();
      toggle();
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [toggle]);

  // eslint-disable-next-line react-hooks/exhaustive-deps
  const selectedKey = useMemo(() => activeMenuKey(menu, p.pathname), [sig, p.pathname]);
  const selectedLabel = menu.find((m) => m.key === selectedKey)?.label;
  const breadcrumbs = p.breadcrumbs ?? (selectedLabel ? [{ label: selectedLabel }] : []);
  // 帮助块（懒加载）交回的用户菜单项、关于对话框的手册行、⌘K 章节搜索
  const [helpExtras, setHelpExtras] = useState<ShellHelpExtras | null>(null);
  const hasHelp = p.help !== undefined;
  const userMenuItems = useMemo(
    () => (hasHelp && helpExtras ? [...(p.userMenuItems ?? []), ...helpExtras.userMenuItems] : p.userMenuItems),
    [hasHelp, helpExtras, p.userMenuItems],
  );
  const search = (hasHelp && helpExtras?.search) || p.search;
  const baseAbout = resolveAbout(p);
  const aboutExtra = hasHelp ? helpExtras?.aboutExtra : null;
  const about = baseAbout && aboutExtra ? { ...baseAbout, extra: [...(baseAbout.extra ?? []), aboutExtra] } : baseAbout;
  const hasAbout = about !== null;
  const aboutVersion = about?.version;
  const aboutBuildTime = about?.buildTime;
  const [aboutOpen, setAboutOpen] = useState(false);
  const openAbout = useCallback(() => setAboutOpen(true), []);
  const hrefOf = p.hrefOf ?? identity;
  // 下发给页面组件（ListPage 行跳转、DetailPage 前后切换）：引用稳定
  const hrefRef = useRef(hrefOf);
  hrefRef.current = hrefOf;
  const stableHrefOf = useCallback((path: string) => hrefRef.current(path), []);
  const appInfo = useMemo(
    () => ({ name: p.app.name, logo: p.app.logo, buildTime: aboutBuildTime, aboutVersion, openAbout: hasAbout ? openAbout : undefined, navigate: nav, hrefOf: stableHrefOf, help: p.help }),
    [p.app.name, p.app.logo, aboutBuildTime, aboutVersion, hasAbout, openAbout, nav, stableHrefOf, p.help],
  );

  const sidebar = (isCollapsed: boolean, onNavigate: (path: string) => void, onOpenAbout: () => void): ReactElement => (
    <Sidebar
      menu={sideMenu} pinnedKey={back?.key} visibleMenuKeys={sideVisible} menuLoading={p.menuLoading} selectedKey={selectedKey}
      collapsed={isCollapsed} onNavigate={onNavigate} accountHref={p.app.accountHref} version={p.version ?? ''} about={about} onOpenAbout={onOpenAbout}
      onCreateOrg={p.orgSwitcher?.onCreate} navId={navId} guest={p.guest} locales={p.locales} hrefOf={hrefOf}
      badges={p.menuBadges} userMenuItems={userMenuItems}
    />
  );

  return (
    <ShellAppContext.Provider value={appInfo}>
      <CommandProvider>
        <DefaultCommands menu={menu} back={back} pages={pages} visibleMenuKeys={p.visibleMenuKeys} menuLoading={p.menuLoading} onNavigate={nav} onOpenAbout={hasAbout ? openAbout : undefined} />
        <CommandPalette search={search} onNavigate={nav} />
        {overlay && <Suspense fallback={null}><NavOverlay overlay={overlay} /></Suspense>}
        {about && <LazyAboutDialog open={aboutOpen} onClose={() => setAboutOpen(false)} about={about} />}
        <Layout style={{ minHeight: '100vh' }}>
          {narrow ? (
            <Suspense fallback={null}>
              <NavDrawer open={drawerOpen} onClose={() => setDrawerOpen(false)} label={t('navDrawer')}>
                {sidebar(false, (path) => { setDrawerOpen(false); nav(path); }, () => { setDrawerOpen(false); openAbout(); })}
              </NavDrawer>
            </Suspense>
          ) : (
            <Layout.Sider
              theme="light" collapsible trigger={null} collapsed={collapsed}
              width={shellSize.siderWidth} collapsedWidth={shellSize.siderCollapsedWidth}
              style={{
                position: 'sticky', top: 0, height: '100vh', overflow: 'hidden',
                background: 'var(--glint-bg-subtle)', borderInlineEnd: '1px solid var(--glint-border)',
              }}
            >
              {sidebar(collapsed, nav, openAbout)}
            </Layout.Sider>
          )}
          <Layout style={{ minWidth: 0 }}>
            <Topbar
              narrow={narrow} collapsed={collapsed} drawerOpen={drawerOpen} controlsId={navId}
              onToggleCollapsed={toggle} onOpenDrawer={() => setDrawerOpen(true)}
              breadcrumbs={breadcrumbs} onNavigate={nav} hrefOf={hrefOf}
              breadcrumbNode={p.routes && !p.breadcrumbs ? <Suspense fallback={null}><Breadcrumbs trail={trail} onNavigate={nav} hrefOf={hrefOf} switchers={crumbSwitcherNodes?.nodes} replaceLabel={crumbSwitcherNodes?.replace} /></Suspense> : undefined}
              extra={<>
                {p.topbarExtra}
                {hasHelp && <Suspense fallback={<span aria-hidden style={{ width: 32, flex: 'none' }} />}><ShellHelp onExtras={setHelpExtras} appSearch={p.search} keysCtx={keysCtx} /></Suspense>}
                {p.notifications && <NotificationCenter {...p.notifications} />}
              </>}
              accountHref={p.app.accountHref} locales={p.locales} userMenuItems={userMenuItems}
            />
            <Layout.Content style={{ minWidth: 0, padding: p.contentPadding === false ? undefined : space[4] }}>{p.children}</Layout.Content>
          </Layout>
        </Layout>
      </CommandProvider>
    </ShellAppContext.Provider>
  );
}
