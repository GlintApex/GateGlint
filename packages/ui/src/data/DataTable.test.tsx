// packages/ui/src/data/DataTable.test.tsx
import { describe, it, expect, afterEach, vi } from 'vitest';
import { useState } from 'react';
import { renderToString } from 'react-dom/server';
import { NextIntlClientProvider } from 'next-intl';
import { fireEvent, screen, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { renderUI } from '../../test/render';
import { DataTable } from './DataTable';
import zh from '../../messages/zh.json';
import type { GlintColumn } from './tablePrefs';

type Row = { id: string; name: string; email: string; role: string };
const rows: Row[] = [{ id: '1', name: 'Alice', email: 'alice@example.com', role: 'admin' }];
const cols: GlintColumn<Row>[] = [
  { key: 'name', title: 'Name', dataIndex: 'name', width: 200, hideable: false },
  { key: 'email', title: 'Email', dataIndex: 'email' },
  { key: 'role', title: 'Role', dataIndex: 'role', defaultHidden: true },
];
const headers = () => screen.getAllByRole('columnheader').map((h) => h.textContent?.trim());

afterEach(() => { localStorage.clear(); vi.restoreAllMocks(); });

describe('DataTable', () => {
  it('默认按列定义渲染，defaultHidden 列不显示', () => {
    renderUI(<DataTable<Row> rowKey="id" columns={cols} dataSource={rows} pagination={false} />);
    expect(headers()).toEqual(['Name', 'Email']);
  });

  it('列设置：勾选显示 Role，写入 glint.table.<id>；重新挂载后还原', async () => {
    const user = userEvent.setup();
    const { unmount } = renderUI(<DataTable<Row> tableId="t1" rowKey="id" columns={cols} dataSource={rows} pagination={false} />);
    await user.click(screen.getByRole('button', { name: '列设置' }));
    await user.click(screen.getByRole('checkbox', { name: 'Role' }));
    expect(headers()).toEqual(['Name', 'Email', 'Role']);
    expect(JSON.parse(localStorage.getItem('glint.table.t1')!).visible).toEqual({ role: true });
    unmount();
    renderUI(<DataTable<Row> tableId="t1" rowKey="id" columns={cols} dataSource={rows} pagination={false} />);
    expect(headers()).toEqual(['Name', 'Email', 'Role']);
  });

  it('列设置：不可隐藏的列复选框禁用；上移改变顺序；恢复默认清空偏好', async () => {
    const user = userEvent.setup();
    renderUI(<DataTable<Row> tableId="t2" rowKey="id" columns={cols} dataSource={rows} pagination={false} />);
    await user.click(screen.getByRole('button', { name: '列设置' }));
    expect((screen.getByRole('checkbox', { name: 'Name' }) as HTMLInputElement).disabled).toBe(true);
    await user.click(screen.getByRole('button', { name: '上移 Email' }));
    expect(headers()).toEqual(['Email', 'Name']);
    await user.click(screen.getByRole('button', { name: '恢复默认' }));
    expect(headers()).toEqual(['Name', 'Email']);
  });

  it('只剩一个可隐藏列可见时，它的复选框禁用', async () => {
    const user = userEvent.setup();
    const two: GlintColumn<Row>[] = [{ key: 'name', title: 'Name', dataIndex: 'name' }, { key: 'email', title: 'Email', dataIndex: 'email' }];
    renderUI(<DataTable<Row> rowKey="id" columns={two} dataSource={rows} pagination={false} />);
    await user.click(screen.getByRole('button', { name: '列设置' }));
    await user.click(screen.getByRole('checkbox', { name: 'Email' }));
    expect((screen.getByRole('checkbox', { name: 'Name' }) as HTMLInputElement).disabled).toBe(true);
  });

  it('键盘调整列宽：→ 加 16px，Shift+→ 加 64px，并持久化', () => {
    renderUI(<DataTable<Row> tableId="t3" rowKey="id" columns={cols} dataSource={rows} pagination={false} />);
    const handle = screen.getByRole('separator', { name: '调整列宽：Name' });
    expect(handle.getAttribute('aria-valuenow')).toBe('200');
    fireEvent.keyDown(handle, { key: 'ArrowRight' });
    fireEvent.keyDown(handle, { key: 'ArrowRight', shiftKey: true });
    expect(handle.getAttribute('aria-valuenow')).toBe('280');
    expect(JSON.parse(localStorage.getItem('glint.table.t3')!).widths).toEqual({ name: 280 });
  });

  it('拖拽调整列宽：按下-移动-松开后宽度变化，且不小于 minWidth', () => {
    renderUI(<DataTable<Row> rowKey="id" columns={[{ ...cols[0], minWidth: 120 }, cols[1]]} dataSource={rows} pagination={false} />);
    const handle = screen.getByRole('separator', { name: '调整列宽：Name' });
    fireEvent.pointerDown(handle, { clientX: 100, pointerId: 1 });
    fireEvent.pointerMove(handle, { clientX: 150, pointerId: 1 });
    fireEvent.pointerUp(handle, { clientX: 150, pointerId: 1 });
    expect(handle.getAttribute('aria-valuenow')).toBe('250');
    fireEvent.pointerDown(handle, { clientX: 100, pointerId: 1 });
    fireEvent.pointerMove(handle, { clientX: -500, pointerId: 1 });
    fireEvent.pointerUp(handle, { clientX: -500, pointerId: 1 });
    expect(handle.getAttribute('aria-valuenow')).toBe('120');
  });

  it('行高切换为紧凑：表格使用 small 尺寸', async () => {
    const user = userEvent.setup();
    const { container } = renderUI(<DataTable<Row> rowKey="id" columns={cols} dataSource={rows} pagination={false} />);
    await user.click(screen.getByRole('button', { name: '列设置' }));
    await user.click(screen.getByText('紧凑'));
    expect(container.querySelector('.ant-table-small')).not.toBeNull();
  });

  it('存储不可用（setItem 抛错）时照常工作，只是不持久化', async () => {
    vi.spyOn(Storage.prototype, 'setItem').mockImplementation(() => { throw new Error('quota'); });
    const user = userEvent.setup();
    renderUI(<DataTable<Row> tableId="t4" rowKey="id" columns={cols} dataSource={rows} pagination={false} />);
    await user.click(screen.getByRole('button', { name: '列设置' }));
    await user.click(screen.getByRole('checkbox', { name: 'Role' }));
    expect(headers()).toEqual(['Name', 'Email', 'Role']);
  });

  it('settings=false 时不显示列设置按钮；resizable=false 时没有拖拽手柄', () => {
    renderUI(<DataTable<Row> rowKey="id" columns={cols} dataSource={rows} pagination={false} settings={false} resizable={false} />);
    expect(screen.queryByRole('button', { name: '列设置' })).toBeNull();
    expect(screen.queryByRole('separator')).toBeNull();
  });

  it('toolbarExtra 渲染在工具栏里', () => {
    renderUI(<DataTable<Row> rowKey="id" columns={cols} dataSource={rows} pagination={false} toolbarExtra={<button>导出</button>} />);
    const bar = screen.getByRole('toolbar');
    expect(within(bar).getByRole('button', { name: '导出' })).toBeTruthy();
  });

  it('同一实例 tableId 变化时重新读取新表的偏好', () => {
    localStorage.setItem('glint.table.a', JSON.stringify({ v: 1, order: [], visible: { role: true }, widths: {}, density: 'default' }));
    localStorage.setItem('glint.table.b', JSON.stringify({ v: 1, order: [], visible: { email: false }, widths: {}, density: 'default' }));
    const Host = () => {
      const [id, setId] = useState('a');
      return <><button onClick={() => setId('b')}>switch</button><DataTable<Row> tableId={id} rowKey="id" columns={cols} dataSource={rows} pagination={false} /></>;
    };
    renderUI(<Host />);
    expect(headers()).toEqual(['Name', 'Email', 'Role']);
    fireEvent.click(screen.getByRole('button', { name: 'switch' }));
    expect(headers()).toEqual(['Name']);
  });

  it('挂载前不写存储：首次渲染不会用默认偏好覆盖已存偏好', () => {
    const stored = JSON.stringify({ v: 1, order: [], visible: { role: true }, widths: {}, density: 'default' });
    localStorage.setItem('glint.table.keep', stored);
    renderUI(<DataTable<Row> tableId="keep" rowKey="id" columns={cols} dataSource={rows} pagination={false} />);
    expect(localStorage.getItem('glint.table.keep')).toBe(stored);
    expect(headers()).toEqual(['Name', 'Email', 'Role']);
  });

  it('服务端渲染不读存储：已存偏好不影响 renderToString 输出（默认列）', () => {
    localStorage.setItem('glint.table.ssr', JSON.stringify({ v: 1, order: [], visible: { email: false, role: true }, widths: {}, density: 'default' }));
    const getItem = vi.spyOn(Storage.prototype, 'getItem');
    const html = renderToString(
      <NextIntlClientProvider locale="zh" messages={zh}>
        <DataTable<Row> tableId="ssr" rowKey="id" columns={cols} dataSource={rows} pagination={false} />
      </NextIntlClientProvider>,
    );
    expect(getItem).not.toHaveBeenCalled();
    expect(html).toContain('Email');
    expect(html).not.toContain('Role');
  });
});
