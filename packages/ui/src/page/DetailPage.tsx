import { lazy, Suspense, type ComponentType, type ReactElement } from 'react';
import { DetailPageView, type DetailPageViewProps } from './DetailPageView';
import { detailNavFactory } from './navPreload';
import type { PrevNextProps } from './PrevNext';

export interface DetailPageProps extends DetailPageViewProps {
  /**
   * true 时当前标签写入网址参数 `tab`（第一个标签为默认值，不写入）：刷新、分享、前进后退可还原。
   * 传 activeKey（受控）时以 activeKey 为准。
   */
  urlState?: true;
  /** 在当前筛选结果中前后切换（href 为应用内路径）；页头右侧显示"上一项 / 下一项"，缺一侧时该按钮禁用 */
  prevNext?: PrevNextProps;
  /** urlState 时 SSR 与水合首帧使用的查询串（同 ListPage initialSearch），首帧即显示网址中的标签 */
  initialSearch?: string;
}

// 网址标签与前后切换按需加载：不用这两项的详情页不带它们的代码；AppShell 空闲时预加载，未完成时以基础视图占位
const DetailPageNav = lazy(detailNavFactory) as unknown as ComponentType<DetailPageProps>;

/** 详情页：头部信息（元信息列表）+ 分区标签页；传 activeKey 时受控；urlState / prevNext 见各自说明 */
export function DetailPage(p: DetailPageProps): ReactElement {
  if (!p.urlState && !p.prevNext) return <DetailPageView {...p} />;
  return <Suspense fallback={<DetailPageView {...p} />}><DetailPageNav {...p} /></Suspense>;
}
