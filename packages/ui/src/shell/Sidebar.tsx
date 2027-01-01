import { useMemo, type ReactElement } from 'react';
import { Badge, Button, Menu, Skeleton, Tooltip, type MenuProps } from 'antd';
import { Plus } from 'lucide-react';
import { useTranslations } from 'next-intl';
import { VersionBadge } from '../components/VersionBadge';
import type { AboutInfo } from '../components/versionInfo';
import { useOrgScope } from '../scope/OrgScope';
import { shellSize, space } from '../theme/tokens';
import type { ShellMenuItem } from './AppShell';
import { OrgSwitcher } from './OrgSwitcher';
import { UserMenu } from './UserMenu';
import type { UserMenuItem } from './userMenuShared';
import { shellLinkClick } from './ShellContext';

type Item = NonNullable<MenuProps['items']>[number];

// 无 displayName / name 的图标（如自定义 forwardRef、压缩后匿名函数）按引用分配递增编号，保证换图标时签名随之变化
const iconIds = new WeakMap<object, number>();
let nextIconId = 0;
function iconSignature(icon: ShellMenuItem['icon'] | undefined): string {
  if (!icon) return '';
  const named = icon.displayName || (icon as { name?: string }).name;
  if (named) return named;
  let id = iconIds.get(icon);
  if (id === undefined) { id = ++nextIconId; iconIds.set(icon, id); }
  return `#${id}`;
}

/** 菜单签名：调用方每次传入内联新数组时，结构不变则签名不变 */
export function menuSignature(menu: readonly ShellMenuItem[]): string {
  return menu.map((m) => `${m.key}|${m.path}|${m.label}|${m.group ?? ''}|${iconSignature(m.icon)}`).join('\n');
}

const badgeLinkStyle = { display: 'flex', alignItems: 'center', justifyContent: 'space-between', gap: space[1] } as const;
const badgeTextStyle = { overflow: 'hidden', textOverflow: 'ellipsis', minWidth: 0 } as const;

/** 徽标数值归一：先向下取整（待办数是条数，2.5 显示 2），取整后 ≤0 / 缺失 / 非有限数为 0（不显示） */
function badgeCount(v: number | undefined): number {
  if (typeof v !== 'number' || !Number.isFinite(v)) return 0;
  const n = Math.floor(v);
  return n > 0 ? n : 0;
}

export interface SidebarProps {
  menu: ShellMenuItem[];
  /** 常驻项（作用域返回项）的 key：不依赖菜单数据，menuLoading 时仍显示在骨架屏上方 */
  pinnedKey?: string;
  visibleMenuKeys?: readonly string[] | null;
  menuLoading?: boolean;
  selectedKey: string | null;
  collapsed: boolean;
  onNavigate: (path: string) => void;
  accountHref: string;
  version: string;
  /** 有版本信息时，在用户菜单下方显示版本徽标（收起时隐藏），点击调用 onOpenAbout */
  about?: AboutInfo | null;
  onOpenAbout?: () => void;
  onCreateOrg?: () => void;
  navId?: string;
  guest?: { loginHref: string };
  locales?: readonly string[];
  /** path → 链接 href（如加 locale 前缀）；默认原样 */
  hrefOf?: (path: string) => string;
  /** 菜单项徽标（见 AppShellProps.menuBadges） */
  badges?: Readonly<Record<string, number>>;
  /** 用户菜单自定义项（见 AppShellProps.userMenuItems） */
  userMenuItems?: readonly UserMenuItem[];
}

/** 侧栏内容：顶部组织切换器、中部导航菜单、底部用户菜单（桌面放在 Sider 中，窄屏放在抽屉中） */
export function Sidebar(p: SidebarProps): ReactElement {
  const t = useTranslations('glint.shell');
  const sig = menuSignature(p.menu);
  const { orgs } = useOrgScope();
  // hrefOf 常是内联函数：按"各菜单项的实际 href"做签名，结果不变就不重建菜单项
  const hrefs = p.menu.map((m) => (p.hrefOf ? p.hrefOf(m.path) : m.path));
  const hrefSig = hrefs.join('\n');
  const visibleSig = p.visibleMenuKeys ? p.visibleMenuKeys.join('\n') : null;
  // 徽标签名：只含菜单内、要显示的项（key:数）；不并入 menuSignature（那会让 ⌘K 命令随数字重注册）
  const counts = p.menu.map((m) => (m.key.startsWith('scope-back:') ? 0 : badgeCount(p.badges?.[m.key])));
  const badgeSig = p.menu.map((m, i) => (counts[i] ? `${m.key}:${counts[i]}` : '')).join('\n');

  // 菜单项对象按签名 memo：visibleMenuKeys 变化、menu 以新数组传入都不会重建（只在结构或收起态变化时重建）
  // 闭包里用到 t（徽标的可访问名）却不列为依赖：menu 的 label 已是翻译好的文字、随语言变化进 sig，
  // 切换语言必然改变 sig 而重建，t 不会单独变化。
  const leaves = useMemo(() => new Map<string, Item>(p.menu.map((m, i) => {
    const Icon = m.icon;
    const count = counts[i]!;
    const icon = Icon ? <Icon size={16} aria-hidden /> : undefined;
    // 有徽标时数量写进链接的 aria-label，徽标本身对读屏隐藏（同通知铃铛）；无徽标的项 DOM 与之前一致
    const ariaLabel = count ? t('menuBadge', { label: m.label, count }) : p.collapsed ? m.label : undefined;
    return [m.key, {
      key: m.key,
      // 收起态在图标上显示圆点
      icon: count && p.collapsed && icon ? <Badge dot aria-hidden>{icon}</Badge> : icon,
      // 收起态由 antd 以 title 作悬停提示；展开态不设 title，避免与文字重复
      title: p.collapsed ? m.label : undefined,
      label: (
        <a
          href={hrefs[i]} data-testid={`nav-${m.key}`} aria-label={ariaLabel} onClick={shellLinkClick}
          style={count && !p.collapsed ? badgeLinkStyle : undefined}
        >
          {p.collapsed ? null : count ? <><span style={badgeTextStyle}>{m.label}</span><Badge count={count} overflowCount={99} aria-hidden /></> : m.label}
        </a>
      ),
    }];
  // eslint-disable-next-line react-hooks/exhaustive-deps
  })), [sig, p.collapsed, hrefSig, badgeSig]);

  const items = useMemo<Item[]>(() => {
    const visible = visibleSig === null ? null : new Set(visibleSig.split('\n'));
    const shown = p.menu.filter((m) => !visible || visible.has(m.key));
    const out: Item[] = [];
    let prevGroup: string | undefined;
    let group: { type: 'group'; key: string; label: string; children: Item[] } | null = null;
    shown.forEach((m, i) => {
      const leaf = leaves.get(m.key)!;
      if (p.collapsed) {
        // 收起态不显示分组标题，用分隔线区分分组
        if (i > 0 && m.group !== prevGroup) out.push({ type: 'divider', key: `divider-${m.key}` });
        out.push(leaf);
      } else if (!m.group) {
        group = null;
        out.push(leaf);
      } else if (group && group.label === m.group) {
        group.children.push(leaf);
      } else {
        group = { type: 'group', key: `group-${m.key}`, label: m.group, children: [leaf] };
        out.push(group);
      }
      prevGroup = m.group;
    });
    return out;
  // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [leaves, visibleSig, p.collapsed]);

  const pathOf = (key: string): string | undefined => p.menu.find((m) => m.key === key)?.path;
  const pinned = p.pinnedKey === undefined ? undefined : leaves.get(p.pinnedKey);
  const menuStyle = { borderInlineEnd: 0, background: 'transparent' } as const;
  const onMenuClick: MenuProps['onClick'] = ({ key }) => { const path = pathOf(key); if (path !== undefined) p.onNavigate(path); };
  const pad = p.collapsed ? (shellSize.siderCollapsedWidth - 24) / 2 : space[2];
  // 收起且 ≤ 1 个组织（没有下拉）时，"创建组织"不放在顶部区域（否则纵向排布会高于顶栏 52），改为顶部区域下方单独一行
  const createBelow = p.collapsed && p.onCreateOrg !== undefined && orgs.length <= 1;

  return (
    <div style={{ display: 'flex', flexDirection: 'column', height: '100%', minHeight: 0 }}>
      {/* 与顶栏同高（52），侧栏与顶栏的分隔线对齐 */}
      <div data-glint-sider-header="" style={{ flex: 'none', height: shellSize.topbarHeight, display: 'flex', alignItems: 'center', paddingInline: pad }}>
        <OrgSwitcher collapsed={p.collapsed} onCreate={createBelow ? undefined : p.onCreateOrg} />
      </div>
      {createBelow && (
        <div style={{ flex: 'none', display: 'flex', justifyContent: 'center', paddingBlockEnd: space[0] }}>
          <Tooltip title={t('createOrg')} placement="right">
            <Button type="text" size="small" aria-label={t('createOrg')} icon={<Plus size={16} aria-hidden />} onClick={p.onCreateOrg} />
          </Tooltip>
        </div>
      )}
      <nav id={p.navId} aria-label={t('navigation')} style={{ flex: 1, minHeight: 0, overflowY: 'auto', overflowX: 'hidden' }}>
        {p.menuLoading
          ? (
            <>
              {pinned && <Menu mode="inline" items={[pinned]} selectedKeys={[]} onClick={onMenuClick} style={menuStyle} />}
              <Skeleton active title={false} paragraph={{ rows: 4 }} style={{ padding: space[3] }} />
            </>
          )
          : <Menu mode="inline" items={items} selectedKeys={p.selectedKey ? [p.selectedKey] : []} onClick={onMenuClick} style={menuStyle} />}
      </nav>
      <div style={{ flex: 'none', padding: space[1], borderBlockStart: '1px solid var(--glint-border)' }}>
        <UserMenu collapsed={p.collapsed} accountHref={p.accountHref} onNavigate={p.onNavigate} version={p.version} guest={p.guest} locales={p.locales} hrefOf={p.hrefOf} extraItems={p.userMenuItems} />
        {!p.collapsed && p.about && <VersionBadge about={p.about} onOpen={p.onOpenAbout} />}
      </div>
    </div>
  );
}
