import type { ReactElement } from 'react';
import { editSearchParams, useLocationSearch } from '../nav/location';
import { DetailPageView } from './DetailPageView';
import { PrevNext } from './PrevNext';
import type { DetailPageProps } from './DetailPage';

/** DetailPage 的网址标签与前后切换（传 urlState 或 prevNext 时按需加载） */
export function DetailPageNav({ urlState, prevNext, initialSearch, ...p }: DetailPageProps): ReactElement {
  const search = useLocationSearch(initialSearch);
  const { tabs, activeKey, onTabChange } = p;
  let active = activeKey;
  if (active === undefined && urlState) {
    const k = new URLSearchParams(search).get('tab');
    active = tabs.some((x) => x.key === k) ? k! : tabs[0]?.key;
  }
  const change = (k: string): void => {
    if (urlState && activeKey === undefined) editSearchParams((sp) => { if (k === tabs[0]?.key) sp.delete('tab'); else sp.set('tab', k); });
    onTabChange?.(k);
  };
  const header = prevNext ? { ...p.header, actions: <>{p.header.actions}<PrevNext {...prevNext} /></> } : p.header;
  return <DetailPageView {...p} header={header} activeKey={active} onTabChange={change} />;
}
