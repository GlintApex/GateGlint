import { useEffect, useMemo, useReducer } from 'react';
import {
  fallbackLabel, resolveTrail, staticLabel,
  type BreadcrumbItem, type RouteDef, type RouteParams, type RouteTable,
} from './core';

// resolveLabel 结果缓存（模块级，浏览器内跨页面共享）：
// 键 = route.id + JSON(该路由自身的参数)；同键并发请求复用同一个 promise；失败回退为最后一个参数值并短期缓存
// （FAIL_TTL 内不重试，避免持续失败时反复请求；过期后下次渲染重试）。App 改名后调用 invalidateRouteLabel，
// 登出 / 切换用户时调用 clearRouteLabelCache。服务端不发起请求（只在 effect 中触发），因此不会跨请求共享。
type Entry =
  | { status: 'pending'; promise: Promise<void> }
  | { status: 'done'; label: string; expires?: number };

/** 失败结果的缓存时长 */
const FAIL_TTL = 30_000;

const cache = new Map<string, Entry>();
const listeners = new Set<() => void>();

const keyOf = (routeId: string, params: RouteParams): string => routeId + JSON.stringify(params);
const notify = (): void => { for (const l of [...listeners]) l(); };

/** 读缓存：已解析返回名称；加载中 / 未请求返回 undefined */
export function peekRouteLabel(route: RouteDef, params: RouteParams): string | undefined {
  const e = cache.get(keyOf(route.id, params));
  return e?.status === 'done' ? e.label : undefined;
}

/** 确保已发起解析（同键只发一次）；结算后通知订阅者 */
export function ensureRouteLabel(route: RouteDef, params: RouteParams): void {
  const resolve = route.resolveLabel;
  if (!resolve) return;
  const key = keyOf(route.id, params);
  const old = cache.get(key);
  if (old && !(old.status === 'done' && old.expires !== undefined && old.expires <= Date.now())) return;
  const settle = (label: string, failed?: boolean): void => {
    // 期间被 invalidate 过（条目已换成新的或已删除）则丢弃本次结果
    if (cache.get(key) !== entry) return;
    cache.set(key, failed ? { status: 'done', label, expires: Date.now() + FAIL_TTL } : { status: 'done', label });
    notify();
  };
  const fail = (): void => settle(fallbackLabel(route, params), true);
  const promise = Promise.resolve()
    .then(() => resolve(params))
    .then((label) => (typeof label === 'string' && label ? settle(label) : fail()), fail);
  const entry: Entry = { status: 'pending', promise };
  cache.set(key, entry);
}

/**
 * 让 resolveLabel 缓存失效（实体改名后调用）：只传 routeId 时清除该路由全部参数组合；
 * 已挂载的面包屑 / 标题会重新解析。
 */
export function invalidateRouteLabel(routeId: string, params?: RouteParams): void {
  if (params) cache.delete(keyOf(routeId, params));
  else for (const k of [...cache.keys()]) if (k.startsWith(`${routeId}{`)) cache.delete(k);
  notify();
}

/** 清空全部 resolveLabel 缓存（登出 / 切换用户时调用，避免上一位用户的实体名称残留）；已挂载的面包屑会重新解析 */
export function clearRouteLabelCache(): void {
  cache.clear();
  notify();
}

/**
 * 当前 pathname 的面包屑（从根到当前页）。带 resolveLabel 的层先显示回退名并标记 loading，解析后替换为实体名称，
 * 失败保持回退名（最后一个参数值，通常是 ID）。末项（当前页）没有 href；pathname 未匹配任何路由时返回最近的已知祖先（均可点击）。
 * 返回值在内容不变时保持同一引用。
 */
export function useBreadcrumbTrail(table: RouteTable, pathname: string): BreadcrumbItem[] {
  const [version, bump] = useReducer((n: number) => n + 1, 0);
  const { entries, exact } = useMemo(() => resolveTrail(table, pathname), [table, pathname]);

  useEffect(() => {
    listeners.add(bump);
    return () => { listeners.delete(bump); };
  }, []);

  // 每次渲染（含缓存失效后的通知）都确保已发起解析；ensure 本身按键去重
  useEffect(() => {
    for (const e of entries) ensureRouteLabel(e.route, e.params);
  }, [entries, version]);

  const items = entries.map((e, i): BreadcrumbItem => {
    let label: string;
    let loading = false;
    if (e.route.resolveLabel) {
      // 加载中先显示回退名（最后一个参数值），解析后替换，宽度变化小
      const hit = peekRouteLabel(e.route, e.params);
      label = hit ?? fallbackLabel(e.route, e.params);
      loading = hit === undefined;
    } else label = staticLabel(e.route, e.params);
    const item: BreadcrumbItem = exact && i === entries.length - 1 ? { label } : { label, href: e.href };
    if (loading) item.loading = true;
    return item;
  });
  const sig = JSON.stringify(items);
  // eslint-disable-next-line react-hooks/exhaustive-deps
  return useMemo(() => items, [sig]);
}
