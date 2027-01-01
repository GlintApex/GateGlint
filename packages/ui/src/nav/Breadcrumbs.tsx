import { useState, type CSSProperties, type MouseEvent, type ReactElement, type ReactNode } from 'react';
import { Breadcrumb, Dropdown } from 'antd';
import { ArrowLeft } from 'lucide-react';
import { useTranslations } from 'next-intl';
import { space } from '../theme/tokens';
import { isPlainClick, shellLinkClick } from '../shell/ShellContext';
import { useNarrow } from '../shell/useNarrow';
import type { BreadcrumbItem } from './core';

export interface BreadcrumbsProps {
  /** useBreadcrumbTrail / routeTrail 的结果；有 href 的项可点击，末项无 href 时为当前页 */
  trail: readonly BreadcrumbItem[];
  /** 普通点击时调用（收到原始 href）；修饰键点击交给浏览器 */
  onNavigate: (href: string) => void;
  /** 超过此数量时折叠中间项（保留首项与末尾 2 项），默认 4 */
  maxVisible?: number;
  /** href → 链接地址（如加 locale 前缀）；默认原样 */
  hrefOf?: (href: string) => string;
  /**
   * 切换器（如项目切换器 ▾）：key 为 trail 下标，值渲染在该项之后（链接之外，不嵌套交互元素）。
   * 带切换器的项永不被折叠；窄屏时切换器紧随所属项（上一级 / 当前页），所属项被隐藏的则显示在"上一级"链接之后；每个切换器包在 role=group（aria-label 为所属项名称）中。不传时与 0.2.0 一致。
   */
  switchers?: Readonly<Record<number, ReactNode>>;
  /**
   * 由切换器取代文字的项（trail 下标）：这些项不再渲染文字链接，只剩切换器（切换器须自带可见名称），窄屏同理；
   * role=group 的 aria-label 仍为该项名称，是当前页时 aria-current 移到该 group 上。没有切换器的下标忽略。
   */
  replaceLabel?: readonly number[];
  /** 导航地标名称；默认"面包屑" */
  ariaLabel?: string;
  style?: CSSProperties;
}

const ellipsis: CSSProperties = { overflow: 'hidden', textOverflow: 'ellipsis', whiteSpace: 'nowrap', minWidth: 0 };
/** 视觉隐藏、读屏可读 */
const srOnly: CSSProperties = { position: 'absolute', width: 1, height: 1, margin: -1, padding: 0, border: 0, overflow: 'hidden', clip: 'rect(0 0 0 0)', whiteSpace: 'nowrap' };
const switcherStyle: CSSProperties = { display: 'inline-flex', alignItems: 'center', marginInlineStart: space[0], flex: 'none' };
/** 取代文字时不需要与文字之间的间距 */
const replacedStyle: CSSProperties = { ...switcherStyle, marginInlineStart: 0 };
const linkStyle: CSSProperties = { display: 'inline-flex', alignItems: 'center', gap: space[0], flex: 'none' };
/**
 * 各节与分隔符垂直居中：antd 的列表是 flex，各节被最高的一节（切换器按钮 28px）撑高，而文字链接（22px）贴在顶部，
 * 比切换器高约 3px。经 antd 的语义化 styles（item / separator）把每节自身也设为居中的 flex，不覆盖 antd 内部类名。
 * 只在有切换器时传入：没有切换器时各节等高、无需居中，DOM 与之前完全一致。
 */
const centered: CSSProperties = { display: 'inline-flex', alignItems: 'center' };
const crumbStyles = { item: centered, separator: centered };

/** 最近的可点击项（当前页的上一级）：从后往前第一个带 href 的项 */
export function upItem(trail: readonly BreadcrumbItem[]): BreadcrumbItem | undefined {
  for (let i = trail.length - 1; i >= 0; i--) if (trail[i]!.href !== undefined) return trail[i];
  return undefined;
}

/**
 * 面包屑：除当前页外都是真实链接（普通点击走 onNavigate，修饰键交给浏览器）；
 * 超过 maxVisible 时中间折叠为"…"下拉；窄屏只显示"← 上一级"与当前页标题；当前页 aria-current="page"。
 * 带 loading 的项（resolveLabel 解析中）先以弱化样式显示回退名（ID），并带 aria-busy 与读屏可读的"加载中"。
 */
export function Breadcrumbs(p: BreadcrumbsProps): ReactElement {
  const t = useTranslations('glint');
  const narrow = useNarrow();
  const hrefOf = p.hrefOf ?? ((h: string) => h);
  const max = Math.max(p.maxVisible ?? 4, 3);
  const label = p.ariaLabel ?? t('shell.breadcrumb');
  const last = p.trail[p.trail.length - 1];
  const current = last && last.href === undefined ? last : undefined;

  const go = (href: string) => (e: MouseEvent<HTMLAnchorElement>): void => {
    if (!isPlainClick(e)) return;
    e.preventDefault();
    p.onNavigate(href);
  };
  const text = (b: BreadcrumbItem): ReactNode => (b.loading
    ? <span aria-busy="true" style={{ color: 'var(--glint-text-secondary)' }}>{b.label}<span style={srOnly}>{` ${t('common.loading')}`}</span></span>
    : b.label);
  const node = (b: BreadcrumbItem): ReactNode => (b === current
    ? <span aria-current="page" style={ellipsis}>{text(b)}</span>
    : b.href !== undefined ? <a href={hrefOf(b.href)} onClick={go(b.href)}>{text(b)}</a> : text(b));

  // 带切换器的项下标（升序）
  const sw = p.switchers ?? {};
  const withSwitcher = Object.keys(p.switchers ?? {}).map(Number).filter((i) => p.trail[i] !== undefined && sw[i] != null).sort((a, b) => a - b);
  const replaced = (i: number): boolean => p.replaceLabel?.includes(i) === true && withSwitcher.includes(i);
  const ariaCurrent = (i: number): 'page' | undefined => (replaced(i) && p.trail[i] === current ? 'page' : undefined);

  if (narrow) {
    // 切换器紧随所属项：当前项的在当前标题后；其余（上一级或被隐藏的祖先）在"上一级"链接后（最近的可见祖先位置）
    const curIdx = current ? p.trail.length - 1 : -1;
    const grp = (i: number): ReactNode => (
      <span key={`sw-${i}`} role="group" aria-label={p.trail[i]!.label} aria-current={ariaCurrent(i)} style={switcherStyle}>{sw[i]}</span>
    );
    const up = upItem(p.trail);
    return (
      <nav aria-label={label} style={{ display: 'flex', alignItems: 'center', gap: space[1], minWidth: 0, ...p.style }}>
        {up?.href !== undefined && (
          <a href={hrefOf(up.href)} onClick={go(up.href)} style={linkStyle} aria-label={`${t('nav.upTo')}：${up.label}`}>
            <ArrowLeft size={16} aria-hidden />{t('nav.up')}
          </a>
        )}
        {withSwitcher.filter((i) => i !== curIdx).map(grp)}
        {current && !replaced(curIdx) && <span aria-current="page" style={{ ...ellipsis, fontWeight: 500 }}>{text(current)}</span>}
        {withSwitcher.includes(curIdx) && grp(curIdx)}
      </nav>
    );
  }

  // 折叠：首项 + "…" + 末尾 2 项；带切换器的项保留（相邻的被折叠项合并为一个"…"）
  const n = p.trail.length;
  const keep = (i: number): boolean => i === 0 || i >= n - 2 || withSwitcher.includes(i);
  const shown: ({ item: BreadcrumbItem; index: number } | { folded: BreadcrumbItem[]; key: number })[] = [];
  if (n > max) {
    let run: BreadcrumbItem[] = [];
    p.trail.forEach((item, index) => {
      if (keep(index)) {
        if (run.length) { shown.push({ folded: run, key: index }); run = []; }
        shown.push({ item, index });
      } else run.push(item);
    });
  } else p.trail.forEach((item, index) => shown.push({ item, index }));

  const more = (folded: readonly BreadcrumbItem[]): ReactNode => (
    <MoreMenu folded={folded} label={t('nav.more')} hrefOf={hrefOf} onNavigate={p.onNavigate} />
  );

  return (
    <Breadcrumb
      aria-label={label}
      style={{ minWidth: 0, overflow: 'hidden', whiteSpace: 'nowrap', ...p.style }}
      styles={withSwitcher.length > 0 ? crumbStyles : undefined}
      items={shown.map((b) => ('folded' in b
        ? { key: `more-${b.key}`, title: more(b.folded) }
        : {
          key: `${b.index}-${b.item.href ?? ''}`,
          title: sw[b.index] != null
            ? <>{!replaced(b.index) && node(b.item)}<span role="group" aria-label={b.item.label} aria-current={ariaCurrent(b.index)} style={replaced(b.index) ? replacedStyle : switcherStyle}>{sw[b.index]}</span></>
            : node(b.item),
        }))}
    />
  );
}

/** 折叠项的"…"下拉（每组折叠项各自管理展开状态） */
function MoreMenu(p: { folded: readonly BreadcrumbItem[]; label: string; hrefOf: (h: string) => string; onNavigate: (href: string) => void }): ReactElement {
  const [open, setOpen] = useState(false);
  return (
    <Dropdown
      trigger={['click']} autoFocus open={open} onOpenChange={setOpen}
      menu={{
        items: p.folded.map((b, i) => ({
          key: String(i),
          label: b.href !== undefined ? <a href={p.hrefOf(b.href)} onClick={shellLinkClick}>{b.label}</a> : b.label,
        })),
        onClick: ({ key }) => { const href = p.folded[Number(key)]?.href; if (href !== undefined) p.onNavigate(href); },
      }}
    >
      <button type="button" aria-label={p.label} aria-haspopup="menu" aria-expanded={open} style={{ border: 0, background: 'none', padding: 0, cursor: 'pointer', color: 'inherit', font: 'inherit' }}>…</button>
    </Dropdown>
  );
}
