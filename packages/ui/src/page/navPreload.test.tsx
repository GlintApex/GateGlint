import { describe, it, expect } from 'vitest';
import { renderUI } from '../../test/render';
import { ListPage } from './ListPage';
import { DetailPage } from './DetailPage';
import { detailNavFactory, listNavFactory, preloadPageNav } from './navPreload';

// 独立文件：保证本文件内 ListPage / DetailPage 的 lazy 尚未被其它用例解析过
interface Row { id: string; n: number }
const ROWS: Row[] = Array.from({ length: 25 }, (_, i) => ({ id: `r${i}`, n: i }));
const TABS = [{ key: 'overview', label: '概览', children: 'A' }, { key: 'members', label: '成员', children: 'B' }];

describe('预加载（AppShell 空闲时调用 preloadPageNav）', () => {
  it('预加载完成后，首次渲染即为网址同步版本，不先渲染基础视图再整体替换', async () => {
    preloadPageNav();
    await Promise.all([listNavFactory(), detailNavFactory()]);
    window.history.replaceState(null, '', '/list?page=2&tab=members');
    renderUI(<ListPage<Row> header={{ title: '项目' }} urlState table={{ columns: [{ title: 'n', dataIndex: 'n' }], dataSource: ROWS, rowKey: 'id', pagination: { pageSize: 10 } }} />);
    // 同步断言（没有 await）：lazy 拿到同步 thenable，未经过 fallback
    expect(document.querySelector('.ant-pagination-item-active')?.textContent).toBe('2');
    renderUI(<DetailPage header={{ title: '项目' }} tabs={TABS} urlState />);
    expect(document.querySelector('[role="tab"][aria-selected="true"]')?.textContent).toBe('成员');
    window.history.replaceState(null, '', '/');
  });
});
