import type { BreadcrumbItem } from './core';

/** 标题分隔符 */
const SEP = ' · ';

/**
 * 浏览器标题：`当前 · 父级 … · 应用名`（面包屑倒序，最后接应用名）。纯函数，服务端可用：
 * Next 页面的 generateMetadata 用 `pageTitle(routeTrail(table, pathname), appName)`；
 * AppShell 传入 routes 时会在客户端自动设置 document.title（含 resolveLabel 解析出的实体名称）。
 */
export function pageTitle(trail: readonly Pick<BreadcrumbItem, 'label'>[], appName: string): string {
  return [...trail.map((t) => t.label).filter(Boolean).reverse(), appName].filter(Boolean).join(SEP);
}
