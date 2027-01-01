import type { LucideIcon } from 'lucide-react';

// 路由表核心（纯函数，不依赖 React / antd，不含校验）：匹配、填参、层级解析与显示名。
// AppShell / useBreadcrumbTrail 只依赖本文件；校验与错误文案在 defineRoutes.ts，不进入未使用路由表的 App 的首屏。

/** 路由参数（键为 path 中的 `:name`） */
export type RouteParams = Record<string, string>;

/** 路由表的一项：每个 App 只写一份，菜单、面包屑、浏览器标题、⌘K、错误页"返回上一级"都由它生成 */
export interface RouteDef {
  /** 唯一标识（同时作为菜单 key、命令 id 的一部分） */
  id: string;
  /** 路径模式，参数段以 `:` 开头，如 '/o/:org/members/:userId' */
  path: string;
  /** 已翻译的显示名；函数形式按参数生成（如 (p) => p.section） */
  label: string | ((p: RouteParams) => string);
  /** lucide 图标；进入菜单的路由必须提供 */
  icon?: LucideIcon;
  /** 父路由 id（面包屑层级）；父路由 path 的参数必须是本路由参数的子集 */
  parent?: string;
  /** 菜单分组（已翻译）；有分组或无 parent 的路由进入菜单 */
  group?: string;
  /** 访问判定（参数为 AppShell 的 routeContext）；返回 false 时不出现在菜单与 ⌘K 中 */
  permission?: (ctx: unknown) => boolean;
  /** 异步取实体名称（如成员姓名）；结果按 id + 参数缓存，失败回退为最后一个参数值 */
  resolveLabel?: (p: RouteParams) => Promise<string>;
  /** 快捷键提示，如 'g m'（⌘K 中显示） */
  shortcut?: string;
  /** false 时不进入菜单（仍出现在面包屑与 ⌘K 中） */
  menu?: boolean;
  /**
   * 导航作用域（两层结构，如 'project'）：AppShell 的菜单、⌘K 页面命令与快捷键只取与当前路由同作用域的路由。
   * 未声明时继承 parent 链上最近的声明；根部未声明即组织层（undefined）。面包屑不受影响。
   */
  scope?: string;
}

/** 预编译的匹配器：segments 中以 ':' 开头的为参数段 */
export interface RouteMatcher {
  readonly route: RouteDef;
  readonly segments: readonly string[];
  readonly paramNames: readonly string[];
}

/** 不可变路由表：routes 保持声明顺序；matchers 已按优先级排序（静态段优先） */
export interface RouteTable {
  readonly routes: readonly RouteDef[];
  readonly byId: ReadonlyMap<string, RouteDef>;
  readonly matchers: readonly RouteMatcher[];
}

export interface RouteMatch { route: RouteDef; params: RouteParams }

export const splitPath = (path: string): string[] => path.split('/').filter(Boolean);

function decode(seg: string): string {
  try { return decodeURIComponent(seg); } catch { return seg; }
}

/** 去掉查询串与 hash，按 '/' 切段（忽略多余斜杠与末尾斜杠） */
export function pathnameSegments(pathname: string): string[] {
  const end = pathname.search(/[?#]/);
  return splitPath(end >= 0 ? pathname.slice(0, end) : pathname);
}

export const isParam = (seg: string): boolean => seg.startsWith(':');

/** 在已排序的匹配器中查找（静态段优先）；参数值已 decodeURIComponent */
export function matchSegments(table: RouteTable, segs: readonly string[]): RouteMatch | null {
  for (const m of table.matchers) {
    if (m.segments.length !== segs.length) continue;
    const params: RouteParams = {};
    let ok = true;
    for (let i = 0; i < segs.length; i++) {
      const pat = m.segments[i]!;
      if (isParam(pat)) params[pat.slice(1)] = decode(segs[i]!);
      else if (pat !== segs[i]) { ok = false; break; }
    }
    if (ok) return { route: m.route, params };
  }
  return null;
}

/** 用参数填充路由路径（参数 encodeURIComponent）；缺参数返回 null */
export function fillPath(route: RouteDef, params: RouteParams): string | null {
  const out: string[] = [];
  for (const seg of splitPath(route.path)) {
    if (!isParam(seg)) { out.push(seg); continue; }
    const v = params[seg.slice(1)];
    if (v === undefined || v === '') return null;
    out.push(encodeURIComponent(v));
  }
  return `/${out.join('/')}`;
}

/** 该路由自身 path 中出现的参数（父路由的 resolveLabel / 缓存键只看自己的参数） */
export function ownParams(route: RouteDef, params: RouteParams): RouteParams {
  const out: RouteParams = {};
  for (const seg of splitPath(route.path)) if (isParam(seg)) { const k = seg.slice(1); if (params[k] !== undefined) out[k] = params[k]; }
  return out;
}

/** 静态显示名：函数形式按参数求值；失败回退为最后一个参数值或 id */
export function staticLabel(route: RouteDef, params: RouteParams): string {
  if (typeof route.label === 'string') return route.label;
  try { return route.label(params); } catch { return fallbackLabel(route, params); }
}

/** resolveLabel 失败 / 加载中的回退：本路由最后一个参数值（通常是 ID），没有参数时用静态名 */
export function fallbackLabel(route: RouteDef, params: RouteParams): string {
  const own = Object.values(ownParams(route, params));
  if (own.length) return own[own.length - 1]!;
  return typeof route.label === 'string' ? route.label : route.id;
}

/** 路由的作用域：自身声明优先，否则沿 parent 链取最近的声明；都未声明为组织层（undefined） */
export function routeScope(table: RouteTable, route: RouteDef): string | undefined {
  // 步数上限防御未经 defineRoutes 校验的环
  let cur: RouteDef | undefined = route;
  for (let n = 0; cur && n <= table.routes.length; n++) {
    if (cur.scope !== undefined) return cur.scope;
    cur = cur.parent === undefined ? undefined : table.byId.get(cur.parent);
  }
  return undefined;
}

/** 面包屑的一项：末项（当前页）没有 href */
export interface BreadcrumbItem { label: string; href?: string; loading?: boolean }

/** 一层面包屑的原始信息（含路由与该层参数），供带 resolveLabel 的 hook 使用 */
export interface TrailEntry { route: RouteDef; params: RouteParams; href: string }

/**
 * 解析 pathname 的层级：精确匹配时返回从根到当前路由的各层（exact=true）；
 * 未匹配时逐段截短，找到最近的已知祖先（exact=false，用于 404 页的面包屑与"返回上一级"）。
 */
export function resolveTrail(table: RouteTable, pathname: string): { entries: TrailEntry[]; exact: boolean; params: RouteParams } {
  const segs = pathnameSegments(pathname);
  for (let n = segs.length; n >= 0; n--) {
    const hit = matchSegments(table, segs.slice(0, n));
    if (!hit) continue;
    const entries: TrailEntry[] = [];
    for (let r: RouteDef | undefined = hit.route; r; r = r.parent === undefined ? undefined : table.byId.get(r.parent)) {
      const params = ownParams(r, hit.params);
      entries.unshift({ route: r, params, href: fillPath(r, params) ?? '/' });
    }
    return { entries, exact: n === segs.length, params: hit.params };
  }
  return { entries: [], exact: false, params: {} };
}


/**
 * 当前作用域：pathname 对应路由（未精确匹配时取最近的已知祖先，与面包屑 / 参数补全一致）的 routeScope；
 * 什么都匹配不到时为组织层（undefined）。AppShell 与 routeShortcuts 共用。
 */
export function currentScope(table: RouteTable, pathname: string): string | undefined {
  const last = resolveTrail(table, pathname).entries.at(-1);
  return last ? routeScope(table, last.route) : undefined;
}
