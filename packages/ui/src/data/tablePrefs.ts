import type { ReactNode } from 'react';
import type { ColumnType } from 'antd/es/table';

/** 表格偏好（每个 tableId 一份，存 localStorage）。纯函数，组件只负责交互。 */
export type Density = 'default' | 'compact';
export interface TablePrefs {
  v: 1;
  /** 非固定列的顺序（列 id）；未出现的列按默认顺序追加 */
  order: string[];
  /** 显式的显示/隐藏；未出现的列按 defaultHidden 决定 */
  visible: Record<string, boolean>;
  widths: Record<string, number>;
  density: Density;
}

/** antd 列定义的扩展：hideable=false 不能隐藏；defaultHidden 默认隐藏；minWidth 拖拽下限 */
export type GlintColumnExtras = { hideable?: boolean; defaultHidden?: boolean; minWidth?: number };
export type GlintColumn<T> = ColumnType<T> & GlintColumnExtras;

export const MIN_WIDTH = 60;
export const MAX_WIDTH = 800;
export const DEFAULT_WIDTH = 160;

export const emptyPrefs = (): TablePrefs => ({ v: 1, order: [], visible: {}, widths: {}, density: 'default' });
export const prefsKey = (tableId: string): string => `glint.table.${tableId}`;
export const clampWidth = (w: number, min = MIN_WIDTH): number => Math.round(Math.min(MAX_WIDTH, Math.max(min, w)));

export function columnId(col: GlintColumn<unknown>, index: number): string {
  if (col.key !== undefined && col.key !== null) return String(col.key);
  const di = col.dataIndex;
  if (Array.isArray(di)) return di.join('.');
  if (di !== undefined && di !== null) return String(di);
  return `col${index}`;
}

const isObj = (x: unknown): x is Record<string, unknown> => typeof x === 'object' && x !== null && !Array.isArray(x);

/** 解析存储内容；任何不合法都回到默认，绝不抛错 */
export function parsePrefs(raw: string | null): TablePrefs {
  if (!raw) return emptyPrefs();
  let d: unknown;
  try { d = JSON.parse(raw); } catch { return emptyPrefs(); }
  if (!isObj(d) || d.v !== 1) return emptyPrefs();
  const { order, visible, widths, density } = d;
  if (!Array.isArray(order) || !order.every((x) => typeof x === 'string')) return emptyPrefs();
  if (!isObj(visible) || !Object.values(visible).every((x) => typeof x === 'boolean')) return emptyPrefs();
  if (!isObj(widths) || !Object.values(widths).every((x) => typeof x === 'number' && Number.isFinite(x))) return emptyPrefs();
  return {
    v: 1, order: order as string[], visible: visible as Record<string, boolean>,
    widths: Object.fromEntries(Object.entries(widths as Record<string, number>).map(([k, w]) => [k, clampWidth(w)])),
    density: density === 'compact' ? 'compact' : 'default',
  };
}

interface Entry<T> { id: string; col: GlintColumn<T>; fixed: 'left' | 'right' | null }

function entries<T>(columns: GlintColumn<T>[]): Entry<T>[] {
  return columns.map((col, i) => ({
    id: columnId(col as GlintColumn<unknown>, i), col,
    fixed: col.fixed === 'right' ? 'right' : col.fixed === 'left' || col.fixed === true ? 'left' : null,
  }));
}

/** 左固定 + 按偏好排序的中间列 + 右固定 */
function ordered<T>(columns: GlintColumn<T>[], prefs: TablePrefs): Entry<T>[] {
  const all = entries(columns);
  const mid = all.filter((e) => !e.fixed);
  const rank = new Map(prefs.order.map((id, i) => [id, i]));
  const known = mid.filter((e) => rank.has(e.id)).sort((a, b) => rank.get(a.id)! - rank.get(b.id)!);
  const fresh = mid.filter((e) => !rank.has(e.id));
  return [...all.filter((e) => e.fixed === 'left'), ...known, ...fresh, ...all.filter((e) => e.fixed === 'right')];
}

const hideableOf = (e: Entry<unknown>): boolean => e.col.hideable !== false && !e.fixed;

export function isVisible<T>(col: GlintColumn<T>, id: string, prefs: TablePrefs): boolean {
  if (col.hideable === false || col.fixed) return true;
  return prefs.visible[id] ?? !col.defaultHidden;
}

export function applyPrefs<T>(columns: GlintColumn<T>[], prefs: TablePrefs): Array<{ id: string; col: GlintColumn<T> }> {
  const list = ordered(columns, prefs);
  let shown = list.filter((e) => isVisible(e.col, e.id, prefs));
  // 不允许一列都不剩：保留第一个可隐藏列
  if (!shown.some((e) => !e.fixed)) {
    const first = list.find((e) => !e.fixed);
    if (first) shown = list.filter((e) => e === first || e.fixed);
  }
  return shown.map((e) => ({
    id: e.id,
    col: { ...e.col, width: clampWidth(prefs.widths[e.id] ?? (typeof e.col.width === 'number' ? e.col.width : DEFAULT_WIDTH), e.col.minWidth) },
  }));
}

export function settingsRows<T>(columns: GlintColumn<T>[], prefs: TablePrefs): Array<{ id: string; title: ReactNode; visible: boolean; hideable: boolean; fixed: boolean }> {
  return ordered(columns, prefs).map((e) => ({
    id: e.id, title: typeof e.col.title === 'function' ? e.id : (e.col.title as ReactNode) ?? e.id,
    visible: isVisible(e.col, e.id, prefs), hideable: hideableOf(e as Entry<unknown>), fixed: !!e.fixed,
  }));
}

/** 中间列上移/下移一位（固定列不动）；返回新偏好 */
export function move<T>(prefs: TablePrefs, columns: GlintColumn<T>[], id: string, delta: -1 | 1): TablePrefs {
  const mid = ordered(columns, prefs).filter((e) => !e.fixed).map((e) => e.id);
  const i = mid.indexOf(id);
  const j = i + delta;
  if (i < 0 || j < 0 || j >= mid.length) return prefs;
  const next = mid.slice();
  [next[i], next[j]] = [next[j], next[i]];
  return { ...prefs, order: next };
}

export function setVisible<T>(prefs: TablePrefs, columns: GlintColumn<T>[], id: string, visible: boolean): TablePrefs {
  const e = entries(columns).find((x) => x.id === id);
  if (!e || !hideableOf(e as Entry<unknown>)) return prefs;
  return { ...prefs, visible: { ...prefs.visible, [id]: visible } };
}
