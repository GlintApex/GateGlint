import { useEffect, useId, useRef, useState, type CSSProperties, type ReactElement, type ReactNode } from 'react';
import { Button, theme } from 'antd';
import { useTranslations } from 'next-intl';
import { SlidersHorizontal } from 'lucide-react';
import { shellSize, space, stickyLayer } from '../theme/tokens';
import { useShellApp } from '../shell/ShellContext';
import { useNarrow } from '../shell/useNarrow';

/** 批量选择：count > 0 时显示批量条（已选计数 + 批量操作 + 取消选择） */
export interface StickyToolbarSelection {
  count: number;
  onClear: () => void;
  /** 批量操作按钮（如「批准」「驳回」） */
  actions?: ReactNode;
}

export interface StickyToolbarProps {
  /** 搜索框：始终可见（窄屏也不折叠） */
  search?: ReactNode;
  /** 筛选控件；窄屏且 collapsibleOnNarrow 时折叠到「筛选」按钮后 */
  filters?: ReactNode;
  /** 右侧常驻控件：排序、视图切换、导出等；始终可见 */
  extra?: ReactNode;
  /** 批量选择；count > 0 时显示批量条 */
  selection?: StickyToolbarSelection;
  /** 窄屏（< 768）时筛选折叠到按钮后（默认 true）；折叠入口、搜索与批量条仍吸顶 */
  collapsibleOnNarrow?: boolean;
  /** 窄屏折叠时筛选初始是否展开，默认 false */
  defaultFiltersOpen?: boolean;
  /**
   * 吸顶位置（px）：默认在 AppShell 内取顶栏高度 shellSize.topbarHeight（52），外壳之外为 0。
   * 页面自带滚动容器（AppShell contentPadding={false} 的整页自绘）时按该容器传 0。
   */
  offsetTop?: number;
  /** false 时不吸顶（仍保留底色与分隔线），默认 true */
  sticky?: boolean;
  /** 工具条高度变化（含折叠展开、批量条出现 / 消失；卸载时报 0）：用于让下方表头接在工具条下面吸顶 */
  onHeightChange?: (height: number) => void;
}

/** 最近的纵向滚动祖先；没有（滚动容器是窗口）时返回 null */
function scrollParent(el: HTMLElement): HTMLElement | null {
  for (let p = el.parentElement; p && p !== document.body && p !== document.documentElement; p = p.parentElement) {
    const oy = getComputedStyle(p).overflowY;
    if (oy === 'auto' || oy === 'scroll' || oy === 'overlay') return p;
  }
  return null;
}

/**
 * 常驻控制区（列表 / 卡片墙 / 表格页的筛选、搜索、排序、视图切换、批量操作与已选计数）：吸顶，停在 AppShell 顶栏下方。
 * 规则见 DESIGN.md 第 3 节「常驻控制区吸顶」；列表页直接用 ListPage（默认已用本组件），卡片墙等自定义列表页用本组件，不要手写 position: sticky。
 *
 * position: sticky 在 AppShell 里能正确工作的条件（踩过的坑）：
 * 1. 滚动容器是窗口（document）：AppShell 的 Layout / Layout.Content 不设 overflow，顶栏本身也是 sticky top:0（高 52）。
 *    因此 offsetTop 默认 52；若某个祖先设了 overflow: hidden / auto / scroll（含 overflowX: auto —— 只设一个方向另一个方向也会变成 auto），
 *    该祖先就成了滚动容器，吸顶相对它计算，在窗口滚动时看起来"失效"。包本组件的外层（Card、Tabs 内容区、自写容器）不要设 overflow；
 *    需要横向滚动的只包表格 / 内容本身，不要包住工具条。
 * 2. sticky 只在父元素的盒子内生效：父元素滚出视口时工具条跟着离开。本组件必须是"整个列表区域"的直接子元素
 *    （ListPage 的根节点就是），不要单独包在一个只有工具条高度的 div 里。
 * 3. AppShell 的 contentPadding（24）是内容区内边距，不影响 top：工具条吸在顶栏下沿（top = 52），不是 52 + 24。
 * 4. 层级：stickyLayer.tableHeader(3) < toolbar(4) < topbar(10)，都低于 antd 浮层；筛选下拉默认挂在 body 上，不会被裁剪。
 * 5. 窄屏：表头不再吸顶（只留一层吸顶条），筛选默认折叠；展开的筛选面板限高 25vh 内部滚动，避免吸顶区遮挡超过约 1/3 屏。
 *
 * 吸住后（滚过原位置）加轻阴影（antd boxShadowTertiary），用 IntersectionObserver 检测；不支持时不加阴影，吸顶不受影响。
 */
export function StickyToolbar(p: StickyToolbarProps): ReactElement {
  const t = useTranslations('glint.page');
  const { token } = theme.useToken();
  const shell = useShellApp();
  const narrow = useNarrow();
  const offsetTop = p.offsetTop ?? (shell ? shellSize.topbarHeight : 0);
  const sticky = p.sticky !== false;
  const hasFilters = p.filters !== undefined && p.filters !== null && p.filters !== false;
  const collapsible = (p.collapsibleOnNarrow ?? true) && narrow && hasFilters;
  const [filtersOpen, setFiltersOpen] = useState(p.defaultFiltersOpen ?? false);
  const [stuck, setStuck] = useState(false);
  const barRef = useRef<HTMLDivElement>(null);
  const sentinelRef = useRef<HTMLDivElement>(null);
  const filtersId = useId();
  const sel = p.selection;
  const showBulk = sel !== undefined && sel.count > 0;

  // 吸住检测：工具条前放一个 1px 哨兵，哨兵越过吸顶线（offsetTop）即视为吸住
  useEffect(() => {
    if (!sticky) { setStuck(false); return; }
    const el = sentinelRef.current;
    if (!el || typeof IntersectionObserver === 'undefined') return;
    // 根 = 最近的纵向滚动祖先（页面自带滚动容器时），没有则为视口
    const root = scrollParent(el);
    const io = new IntersectionObserver(([e]) => {
      if (!e) return;
      // rootBounds 已扣除 rootMargin（即吸顶线）；哨兵在吸顶线之上才算吸住（在视口下方不算）
      const line = e.rootBounds ? e.rootBounds.top : offsetTop;
      setStuck(!e.isIntersecting && e.boundingClientRect.top < line + 1);
    }, { root, rootMargin: `-${offsetTop}px 0px 0px 0px`, threshold: 0 });
    io.observe(el);
    return () => io.disconnect();
  }, [sticky, offsetTop]);

  // 高度上报：内联回调放 ref，不因回调变化重建观察器
  const onHeight = useRef(p.onHeightChange);
  onHeight.current = p.onHeightChange;
  useEffect(() => {
    const el = barRef.current;
    if (!el) return;
    const report = (): void => onHeight.current?.(el.offsetHeight);
    report();
    const ro = typeof ResizeObserver === 'undefined' ? null : new ResizeObserver(report);
    ro?.observe(el);
    return () => { ro?.disconnect(); onHeight.current?.(0); };
  }, []);

  const style: CSSProperties = {
    ...(sticky ? { position: 'sticky', top: offsetTop, zIndex: stickyLayer.toolbar } : null),
    display: 'flex', flexDirection: 'column', gap: space[2],
    paddingBlock: space[2], marginBlockEnd: space[3],
    background: 'var(--glint-bg)', borderBlockEnd: '1px solid var(--glint-border)',
    boxShadow: stuck ? token.boxShadowTertiary : 'none',
  };
  const row: CSSProperties = { display: 'flex', flexWrap: 'wrap', alignItems: 'center', gap: space[2] };
  const hasMain = p.search || hasFilters || p.extra;

  return (
    <>
      <div ref={sentinelRef} aria-hidden style={{ height: 1, marginBlockEnd: -1 }} />
      <div ref={barRef} data-glint-sticky-toolbar="" data-stuck={stuck ? '' : undefined} style={style}>
        {hasMain && (
          // 窄屏：搜索、筛选入口与右侧控件挤在一行（不换行），搜索框占剩余宽度，吸顶区保持矮
          <div style={narrow ? { ...row, flexWrap: 'nowrap' } : row}>
            {p.search && (narrow ? <div style={{ flex: '1 1 auto', minWidth: 0 }}>{p.search}</div> : p.search)}
            {collapsible && (
              <Button
                icon={<SlidersHorizontal size={16} aria-hidden />} aria-expanded={filtersOpen} aria-controls={filtersId} style={{ flexShrink: 0 }}
                onClick={() => setFiltersOpen((o) => !o)}
              >
                {t('filterToggle')}
              </Button>
            )}
            {hasFilters && !collapsible && p.filters}
            {p.extra && <div style={{ ...row, flexWrap: narrow ? 'nowrap' : 'wrap', flexShrink: 0, marginInlineStart: 'auto' }}>{p.extra}</div>}
          </div>
        )}
        {collapsible && (
          // 折叠时仍保留节点（hidden）：筛选控件的内部状态不丢，aria-controls 指向存在的元素。
          // 内联 display 会盖过 hidden 属性，折叠时必须显式 display: none
          <div id={filtersId} hidden={!filtersOpen} style={{ ...row, display: filtersOpen ? 'flex' : 'none', maxHeight: '25vh', overflowY: 'auto' }}>
            {p.filters}
          </div>
        )}
        {showBulk && (
          <div
            role="toolbar" aria-label={t('bulkBar')}
            style={{ ...row, padding: `${space[1]}px ${space[2]}px`, background: token.colorFillTertiary, borderRadius: token.borderRadius }}
          >
            <span aria-live="polite">{t('selectedCount', { count: sel.count })}</span>
            {sel.actions}
            <Button type="link" size="small" onClick={sel.onClear}>{t('clearSelection')}</Button>
          </div>
        )}
      </div>
    </>
  );
}
