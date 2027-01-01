import {
  fillPath, isParam, matchSegments, pathnameSegments, resolveTrail, routeScope, splitPath, staticLabel, fallbackLabel,
  type BreadcrumbItem, type RouteDef, type RouteMatch, type RouteMatcher, type RouteParams, type RouteTable,
} from './core';

// 路由表的定义与校验（纯函数）：主入口与服务端入口 @glintapex/ui/routes 都导出它，
// 供 Next 的 generateMetadata、路由守卫等服务端代码使用。
export type { BreadcrumbItem, RouteDef, RouteMatch, RouteMatcher, RouteParams, RouteTable } from './core';
export { routeScope } from './core';

/** 同段数的匹配器之间：逐段比较，静态段优先于参数段 */
function compareMatchers(a: RouteMatcher, b: RouteMatcher): number {
  const n = Math.min(a.segments.length, b.segments.length);
  for (let i = 0; i < n; i++) {
    const d = Number(isParam(a.segments[i]!)) - Number(isParam(b.segments[i]!));
    if (d !== 0) return d;
  }
  return a.segments.length - b.segments.length;
}

/** 生产环境快捷键冲突的告警去重（路由表常按语言 / 请求反复构建） */
const warnedShortcuts = new Set<string>();

/**
 * 定义路由表并校验：id 唯一、path 以 '/' 开头且唯一（参数名不同但形状相同也视为重复）、
 * 同一 path 内参数名不重复、parent 存在、无环、父路由的参数是子路由参数的子集、
 * 同一作用域内 shortcut 不重复（忽略多余空白）。
 * 快捷键按作用域隔离（作用域解析同 routeScope：自身 scope 优先，否则沿 parent 链继承，都未声明为组织层）：
 * 外壳只启用当前作用域的快捷键，因此不同作用域可复用同一按键（如组织层与项目层都用 'g m'）。
 * 同一作用域内重复只是可降级问题（后者不生效）：开发 / 测试环境报错（含冲突双方 id）；生产环境告警一次并以先声明者为准
 * （去掉后者的 shortcut），避免一个冲突让整个应用不可用。
 */
export function defineRoutes(defs: RouteDef[]): RouteTable {
  const byId = new Map<string, RouteDef>();
  const shapes = new Map<string, string>();
  const parsed: { def: RouteDef; segments: string[]; paramNames: string[] }[] = [];
  for (const d of defs) {
    if (!d.id) throw new Error('[defineRoutes] 路由缺少 id');
    if (byId.has(d.id)) throw new Error(`[defineRoutes] 路由 id 重复：${d.id}`);
    if (!d.path.startsWith('/')) throw new Error(`[defineRoutes] 路由 ${d.id} 的 path 必须以 '/' 开头：${d.path}`);
    const segments = splitPath(d.path);
    const paramNames = segments.filter(isParam).map((s) => s.slice(1));
    if (paramNames.some((n) => !n)) throw new Error(`[defineRoutes] 路由 ${d.id} 的参数名为空：${d.path}`);
    if (new Set(paramNames).size !== paramNames.length) throw new Error(`[defineRoutes] 路由 ${d.id} 的参数名重复：${d.path}`);
    const shape = `/${segments.map((s) => (isParam(s) ? ':' : s)).join('/')}`;
    const dup = shapes.get(shape);
    if (dup !== undefined) throw new Error(`[defineRoutes] 路由 ${d.id} 与 ${dup} 的 path 重复：${d.path}`);
    shapes.set(shape, d.id);
    byId.set(d.id, d);
    parsed.push({ def: d, segments, paramNames });
  }
  for (const { def: route, paramNames } of parsed) {
    if (route.parent === undefined) continue;
    const parent = byId.get(route.parent);
    if (!parent) throw new Error(`[defineRoutes] 路由 ${route.id} 的 parent 不存在：${route.parent}`);
    const own = new Set(paramNames);
    const missing = splitPath(parent.path).filter(isParam).map((s) => s.slice(1)).filter((n) => !own.has(n));
    if (missing.length) throw new Error(`[defineRoutes] 路由 ${route.id} 缺少父路由 ${parent.id} 需要的参数：${missing.join(', ')}`);
    // 沿 parent 链向上走，回到自身即为环
    const seen = new Set<string>([route.id]);
    for (let cur = parent; cur.parent !== undefined; cur = byId.get(cur.parent)!) {
      if (seen.has(cur.id)) throw new Error(`[defineRoutes] 路由 parent 存在环：${route.id}`);
      seen.add(cur.id);
      if (!byId.has(cur.parent)) break; // 由该路由自己的校验报错
    }
  }
  // parent 已校验（存在、无环）后再按作用域检查快捷键：作用域可能沿 parent 链继承
  const draft = { routes: parsed.map((p) => p.def), byId } as unknown as RouteTable;
  const keys = new Map<string, string>(); // `${作用域}\u0000${按键}` → 先声明者 id
  const matchers: RouteMatcher[] = [];
  const frozen = new Map<string, RouteDef>();
  for (const { def: d, segments, paramNames } of parsed) {
    let def = d;
    if (d.shortcut) {
      const k = d.shortcut.trim().split(/\s+/).join(' ');
      const scope = routeScope(draft, d);
      const slot = `${scope ?? ''}\u0000${k}`;
      const other = keys.get(slot);
      if (other === undefined) keys.set(slot, d.id);
      else {
        const where = scope === undefined ? '' : `（作用域 ${scope}）`;
        const msg = `[defineRoutes] 路由 ${d.id} 与 ${other} 的快捷键重复${where}：${k}`;
        if (process.env.NODE_ENV !== 'production') throw new Error(msg);
        if (!warnedShortcuts.has(msg)) { warnedShortcuts.add(msg); console.warn(`${msg}（以 ${other} 为准）`); }
        const { shortcut: _drop, ...rest } = d;
        def = rest;
      }
    }
    const route = Object.freeze({ ...def });
    frozen.set(d.id, route);
    matchers.push(Object.freeze({ route, segments: Object.freeze(segments), paramNames: Object.freeze(paramNames) }));
  }
  byId.clear();
  for (const [id, r] of frozen) byId.set(id, r);
  const sorted = [...matchers].sort(compareMatchers);
  return Object.freeze({ routes: Object.freeze(matchers.map((m) => m.route)), byId, matchers: Object.freeze(sorted) });
}

/** 按 pathname（可带查询串 / hash / 末尾斜杠）匹配路由；静态段优先于参数段 */
export function matchRoute(table: RouteTable, pathname: string): RouteMatch | null {
  return matchSegments(table, pathnameSegments(pathname));
}

/** 按路由 id 生成路径；id 不存在或缺参数时抛错（用于链接、跳转） */
export function routePath(table: RouteTable, id: string, params: RouteParams = {}): string {
  const route = table.byId.get(id);
  if (!route) throw new Error(`[routePath] 未知路由：${id}`);
  const path = fillPath(route, params);
  if (path === null) throw new Error(`[routePath] 路由 ${id} 缺少参数：${route.path}`);
  return path;
}

/**
 * 同步面包屑（不触发 resolveLabel，服务端可用，如 generateMetadata）：
 * 带 resolveLabel 的层显示回退名（ID），客户端请用 useBreadcrumbTrail。
 */
export function routeTrail(table: RouteTable, pathname: string): BreadcrumbItem[] {
  const { entries, exact } = resolveTrail(table, pathname);
  return entries.map((e, i) => {
    const label = e.route.resolveLabel ? fallbackLabel(e.route, e.params) : staticLabel(e.route, e.params);
    return exact && i === entries.length - 1 ? { label } : { label, href: e.href };
  });
}
