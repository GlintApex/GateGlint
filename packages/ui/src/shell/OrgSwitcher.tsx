import { cloneElement, isValidElement, lazy, Suspense, useState, type CSSProperties, type ReactElement, type ReactNode } from 'react';
import { Button, Dropdown, Tooltip, theme, type MenuProps } from 'antd';
import { Check, ChevronsUpDown, Plus } from 'lucide-react';
import { useTranslations } from 'next-intl';
import { useOrgScope } from '../scope/OrgScope';
import { OrgLogo } from '../primitives/Avatar';
import { RoleTag } from '../primitives/Tags';
import { fontSize, radius, space } from '../theme/tokens';
import { useShellApp } from './ShellContext';

/** 超过该数量的组织时，下拉顶部出现搜索框 */
const SEARCH_THRESHOLD = 6;
/** antd small 输入框高度：搜索框加载完成前用同高占位，避免下拉跳动 */
const SEARCH_HEIGHT = 24;

// 搜索框按需加载（只在组织很多时出现）；指向 / 聚焦触发器时预取
const loadSearch = (): Promise<typeof import('./OrgSearchInput')> => import('./OrgSearchInput');
const OrgSearchInput = lazy(() => loadSearch().then((m) => ({ default: m.OrgSearchInput })));
const preloadSearch = (): void => { loadSearch().catch(() => {}); };

const row: CSSProperties = { display: 'flex', alignItems: 'center', gap: space[1], minWidth: 0, width: '100%' };
const nameStyle: CSSProperties = {
  flex: 1, minWidth: 0, overflow: 'hidden', textOverflow: 'ellipsis', whiteSpace: 'nowrap',
  fontWeight: 600, fontSize: fontSize.body, color: 'var(--glint-text)',
};
/** 原生 button 去掉默认外观（保留浏览器焦点环） */
const triggerStyle: CSSProperties = {
  ...row, margin: 0, padding: space[0], border: 0, background: 'transparent', color: 'inherit', font: 'inherit',
  textAlign: 'start', cursor: 'pointer', borderRadius: radius.control,
};

/**
 * 组织切换器（数据来自 useOrgScope）：
 * - 0 个组织：外壳内显示应用 logo + 名称占位；外壳外不显示；
 * - 1 个组织：静态标识，不可点击、无下拉；
 * - 多个组织：下拉显示 logo / 名称 / 角色，当前项打勾，超过 6 个出现搜索；
 * - 传入 onCreate 才出现"创建组织"入口。
 */
export function OrgSwitcher({ collapsed = false, onCreate }: { collapsed?: boolean; onCreate?: () => void }): ReactElement {
  const t = useTranslations('glint.shell');
  const app = useShellApp();
  const { orgs, current, setCurrent } = useOrgScope();
  const { token } = theme.useToken();
  const [open, setOpen] = useState(false);
  const [query, setQuery] = useState('');

  // ≤ 1 个组织时没有下拉，"创建组织"以独立图标按钮出现（展开在名称右侧，收起在 logo 下方）
  const createButton = onCreate
    ? (
      <Tooltip title={t('createOrg')} placement={collapsed ? 'right' : 'top'}>
        <Button type="text" size="small" aria-label={t('createOrg')} icon={<Plus size={16} aria-hidden />} onClick={onCreate} />
      </Tooltip>
    )
    : null;

  const staticIdentity = (logo: ReactNode, name: string): ReactElement => collapsed
    ? (
      <div style={{ display: 'flex', flexDirection: 'column', alignItems: 'center', gap: space[0] }}>
        <Tooltip title={name} placement="right"><span style={{ display: 'inline-flex' }}>{logo}</span></Tooltip>
        {createButton}
      </div>
    )
    : <div style={row}>{logo}<span style={nameStyle}>{name}</span>{createButton}</div>;

  if (!current) {
    // 无组织（如 allowNoOrg）：外壳内以应用标识占位，外壳外只保留创建入口（如有）
    if (!app) return <>{createButton}</>;
    return staticIdentity(<span style={{ display: 'inline-flex', flex: 'none' }}>{app.logo}</span>, app.name);
  }

  if (orgs.length === 1) {
    return staticIdentity(<OrgLogo src={current.logo} name={current.name} seed={current.gateOrgId} size={24} decorative={!collapsed} />, current.name);
  }

  const q = query.trim().toLowerCase();
  const shown = q ? orgs.filter((o) => o.name.toLowerCase().includes(q)) : orgs;
  const items: MenuProps['items'] = [
    ...shown.map((o) => ({
      key: o.id,
      label: (
        <span style={row}>
          <OrgLogo src={o.logo} name={o.name} seed={o.gateOrgId} size={20} decorative />
          <span style={{ ...nameStyle, fontWeight: 400 }}>{o.name}</span>
          {o.role ? <RoleTag role={o.role} /> : null}
          {o.id === current.id
            ? <Check size={14} role="img" aria-label={t('currentOrg')} style={{ flex: 'none' }} />
            : <span style={{ width: 14, flex: 'none' }} />}
        </span>
      ),
    })),
    ...(shown.length === 0 ? [{ key: '__empty', disabled: true, label: t('noOrgMatch') }] : []),
    ...(onCreate ? [{ type: 'divider' as const }, { key: '__create', icon: <Plus size={14} aria-hidden />, label: t('createOrg') }] : []),
  ];

  const close = (): void => { setOpen(false); setQuery(''); };
  const withSearch = orgs.length > SEARCH_THRESHOLD;

  return (
    <Dropdown
      trigger={['click']}
      open={open}
      onOpenChange={(o) => { if (o) setOpen(true); else close(); }}
      placement="bottomLeft"
      menu={{
        items,
        onClick: ({ key }) => {
          if (key === '__create') onCreate?.();
          else if (key !== '__empty') setCurrent(key);
          close();
        },
      }}
      popupRender={withSearch ? (menu) => (
        // 搜索框与菜单共用一个浮层：浮层外观取 antd token，内部菜单去掉自身阴影
        <div style={{ background: token.colorBgElevated, borderRadius: token.borderRadiusLG, boxShadow: token.boxShadowSecondary, minWidth: 240 }}>
          <div style={{ padding: space[1] }}>
            <Suspense fallback={<div style={{ height: SEARCH_HEIGHT }} />}>
              <OrgSearchInput value={query} placeholder={t('searchOrg')} onChange={setQuery} />
            </Suspense>
          </div>
          {isValidElement<{ style?: CSSProperties }>(menu) ? cloneElement(menu, { style: { boxShadow: 'none' } }) : menu}
        </div>
      ) : undefined}
    >
      <button type="button" aria-haspopup="menu" aria-expanded={open} aria-label={t('switchOrgCurrent', { name: current.name })} style={triggerStyle}
        onPointerEnter={withSearch ? preloadSearch : undefined} onFocus={withSearch ? preloadSearch : undefined}>
        <OrgLogo src={current.logo} name={current.name} seed={current.gateOrgId} size={24} decorative />
        {collapsed ? null : (
          <>
            <span style={nameStyle}>{current.name}</span>
            <ChevronsUpDown size={14} aria-hidden style={{ flex: 'none', color: 'var(--glint-text-tertiary)' }} />
          </>
        )}
      </button>
    </Dropdown>
  );
}
