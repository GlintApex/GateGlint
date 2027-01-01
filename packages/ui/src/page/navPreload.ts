// eslint-disable-next-line @typescript-eslint/no-explicit-any -- 组件属性由 ListPage / DetailPage 包装处断言
import type { ComponentType } from 'react';

// ListPage / DetailPage 的网址能力模块（ListPageNav / DetailPageNav）的加载与缓存。
// AppShell 挂载后（快捷键懒加载块内）空闲时预加载；之后 lazy 拿到的是同步 thenable，首次软导航进入列表 / 详情页时不再先渲染基础视图再整体替换。

type NavModules = { list?: typeof import('./ListPageNav'); detail?: typeof import('./DetailPageNav') };
const mods: NavModules = {};

const loadList = (): Promise<NonNullable<NavModules['list']>> => import('./ListPageNav').then((m) => (mods.list = m));
const loadDetail = (): Promise<NonNullable<NavModules['detail']>> => import('./DetailPageNav').then((m) => (mods.detail = m));

/** 已加载时返回同步 thenable（React.lazy 立即解析，不显示 fallback） */
const now = <T>(v: T): Promise<T> => ({ then: (f: (v: T) => unknown) => f(v) }) as unknown as Promise<T>;

/** React.lazy 的工厂 */
export const listNavFactory = (): Promise<{ default: ComponentType<any> }> =>
  mods.list ? now({ default: mods.list.ListPageNav as ComponentType<any> }) : loadList().then((m) => ({ default: m.ListPageNav as ComponentType<any> }));
export const detailNavFactory = (): Promise<{ default: ComponentType<any> }> =>
  mods.detail ? now({ default: mods.detail.DetailPageNav as ComponentType<any> }) : loadDetail().then((m) => ({ default: m.DetailPageNav as ComponentType<any> }));

/** 预加载两个模块（幂等，失败忽略：真正渲染时会重新加载） */
export function preloadPageNav(): void {
  if (!mods.list) loadList().catch(() => {});
  if (!mods.detail) loadDetail().catch(() => {});
}
