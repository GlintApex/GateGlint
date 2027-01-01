import { lazy, Suspense, type ComponentType, type ReactElement } from 'react';
import { ListPageView, type ListPageViewProps } from './ListPageView';
import { listNavFactory } from './navPreload';

export { LIST_URL_SCHEMA } from './listUrl';

export interface ListPageProps<T> extends ListPageViewProps<T> {
  /**
   * true 时搜索、分页、排序与网址参数同步（见 LIST_URL_SCHEMA）：刷新、分享、前进后退均可还原。
   * 搜索框显示网址中的 q，变化时（含前进后退）调用 search.onChange；改搜索词回到第 1 页。
   */
  urlState?: true;
  /**
   * 行 → 详情页路径（应用内路径）：点击行（链接、按钮、复选框等交互元素除外）跳转，跳转前自动记住列表网址与滚动位置
   * （详情页用 useReturnTo(returnKey).href(列表路径) 回到原状态）；回到列表、数据渲染后自动恢复滚动位置。
   * 行内的名称请仍渲染为链接（键盘可达）：点击链接同样会被记住。
   */
  rowHref?: (row: T) => string;
  /** useReturnTo 的 key，默认 'list'；同一应用有多个列表时按列表区分（如路由 id） */
  returnKey?: string;
  /**
   * urlState 时 SSR 与水合首帧使用的查询串（如 '?page=3'），首帧即为网址中的状态，不会先按默认参数渲染 / 取数。
   * Next：服务端组件 `'?' + new URLSearchParams(await searchParams)`，客户端组件 `'?' + useSearchParams()`。
   */
  initialSearch?: string;
}

// 网址同步与行跳转按需加载：不用这两项的列表页（如成员页）不带它们的代码。
// AppShell 空闲时预加载；未加载完成时以基础视图占位（SSR 时服务端直接渲染完整版本）。
const ListPageNav = lazy(listNavFactory);

/**
 * 列表页：页头 + 筛选/搜索栏 + 批量栏 + 内容（骨架 / 出错 / 空 / 表格四态）。
 * 出错时保留工具栏（搜索、筛选），仅隐藏批量栏与表格。
 * 选择语义：选中项按 rowKey 记录，数据变化时只保留仍在当前 dataSource 中的 key（仅 key 集合变化才清理）。
 * 因此客户端分页下选择跨页保留；服务端分页下换页后页外的 key 自然被清掉。
 * urlState / rowHref 见各自说明。
 */
export function ListPage<T extends object>(p: ListPageProps<T>): ReactElement {
  if (!p.urlState && !p.rowHref) return <ListPageView<T> {...p} />;
  const Nav = ListPageNav as unknown as ComponentType<ListPageProps<T>>;
  return <Suspense fallback={<ListPageView<T> {...p} />}><Nav {...p} /></Suspense>;
}
