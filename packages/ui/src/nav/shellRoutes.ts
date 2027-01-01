import type { LucideIcon } from 'lucide-react';
import { fallbackLabel, fillPath, routeScope, staticLabel, type RouteDef, type RouteParams, type RouteTable } from './core';
import { peekRouteLabel } from './useRoute';

// AppShell 内部使用：由路由表生成菜单项与 ⌘K 页面命令（不从主入口导出）

/** 路由在当前上下文中的可达形态：参数可由当前 pathname 补全、且通过权限判定 */
export interface AvailableRoute { route: RouteDef; href: string; label: string }

/** 权限判定：未声明 permission 的路由继承父链上最近的声明；抛错按拒绝处理 */
const allowed = (table: RouteTable, r: RouteDef, ctx: unknown): boolean => {
  let cur: RouteDef | undefined = r;
  while (cur && !cur.permission) cur = cur.parent === undefined ? undefined : table.byId.get(cur.parent);
  if (!cur) return true;
  try { return cur.permission!(ctx); } catch { return false; }
};

/** availableRoutes 的作用域参数：不过滤作用域（与不传相同） */
export const ALL_SCOPES: unique symbol = Symbol('glint.allScopes');

/**
 * 全部可达路由（声明顺序）：缺参数（如 :userId 无法从当前网址得到）或无权限（含继承自父路由）的不收录。
 * 传入作用域时（含 undefined = 组织层）只收录 routeScope 与之相同的路由；不传或传 ALL_SCOPES 不按作用域过滤。
 * 注意"显式传 undefined"与"不传"语义不同，故用剩余参数区分。
 */
export function availableRoutes(
  table: RouteTable, params: RouteParams, ctx: unknown,
  ...rest: [scope?: string | undefined | typeof ALL_SCOPES]
): AvailableRoute[] {
  const scope = rest.length === 0 ? ALL_SCOPES : rest[0];
  const out: AvailableRoute[] = [];
  for (const r of table.routes) {
    if (scope !== ALL_SCOPES && routeScope(table, r) !== scope) continue;
    if (!allowed(table, r, ctx)) continue;
    const href = fillPath(r, params);
    if (href === null) continue;
    const label = r.resolveLabel ? (peekRouteLabel(r, params) ?? fallbackLabel(r, params)) : staticLabel(r, params);
    out.push({ route: r, href, label });
  }
  return out;
}

export interface RouteMenuItem { key: string; path: string; label: string; icon: LucideIcon; group?: string }

/** 作用域入口：无 parent，或 parent 属于其它作用域（如项目层的"项目概览"挂在组织层的"项目"下） */
function scopeEntry(r: RouteDef, table: RouteTable): boolean {
  if (r.parent === undefined) return true;
  const parent = table.byId.get(r.parent);
  return parent !== undefined && routeScope(table, parent) !== routeScope(table, r);
}

/**
 * 作用域内的顶层路由（未传 table 时只有无 parent 的路由）：
 * - 作用域入口；
 * - 声明了 scope 的作用域中，入口为 menu: false 时，入口的直接子路由（跳过不进菜单的入口）。
 *   组织层（undefined）不适用此条，保持 0.2.0 行为。
 */
function scopeTop(r: RouteDef, table?: RouteTable): boolean {
  if (r.parent === undefined) return true;
  if (!table) return false;
  if (scopeEntry(r, table)) return true;
  const parent = table.byId.get(r.parent);
  return parent !== undefined && parent.menu === false && routeScope(table, r) !== undefined && scopeEntry(parent, table);
}

/**
 * 菜单项：可达、menu !== false、且有 group 或为（作用域内）顶层的路由；
 * 按分组首次出现的顺序归并（同组相邻，Sidebar 才能渲染成一组）。
 * 未声明任何 scope 的路由表传不传 table 结果相同。
 */
export function routeMenu(available: readonly AvailableRoute[], table?: RouteTable): RouteMenuItem[] {
  const items = available
    .filter((a) => a.route.menu !== false && (a.route.group !== undefined || scopeTop(a.route, table)))
    .map((a): RouteMenuItem => ({ key: a.route.id, path: a.href, label: a.label, icon: a.route.icon as LucideIcon, group: a.route.group }));
  const order: (string | undefined)[] = [];
  for (const m of items) if (!order.includes(m.group)) order.push(m.group);
  return order.flatMap((g) => items.filter((m) => m.group === g));
}
