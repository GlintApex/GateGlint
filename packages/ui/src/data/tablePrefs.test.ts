import { describe, it, expect } from 'vitest';
import {
  applyPrefs, clampWidth, columnId, emptyPrefs, move, parsePrefs, prefsKey, setVisible, settingsRows,
  MAX_WIDTH, MIN_WIDTH, type GlintColumn, type TablePrefs,
} from './tablePrefs';

type Row = { name: string; email: string; role: string; ops: string };
const cols: GlintColumn<Row>[] = [
  { key: 'name', title: '名称', dataIndex: 'name', width: 200, hideable: false },
  { key: 'email', title: '邮箱', dataIndex: 'email' },
  { key: 'role', title: '角色', dataIndex: 'role', defaultHidden: true },
  { key: 'ops', title: '操作', fixed: 'right', width: 120 },
];
const ids = (p: TablePrefs) => applyPrefs(cols, p).map((x) => x.id);

describe('tablePrefs', () => {
  it('columnId：key 优先，其次 dataIndex（数组用点连接），再次下标', () => {
    expect(columnId({ key: 'k', dataIndex: 'd' }, 0)).toBe('k');
    expect(columnId({ dataIndex: ['a', 'b'] }, 0)).toBe('a.b');
    expect(columnId({ title: 'x' }, 3)).toBe('col3');
  });

  it('prefsKey 带命名空间', () => {
    expect(prefsKey('runs')).toBe('glint.table.runs');
  });

  it('parsePrefs：空、坏 JSON、版本不对、字段类型不对都回到默认', () => {
    for (const raw of [null, '', '{', '{"v":2}', '{"v":1,"order":"x"}', '[]']) expect(parsePrefs(raw)).toEqual(emptyPrefs());
  });

  it('parsePrefs：合法内容原样还原，宽度被夹到 [MIN, MAX]', () => {
    const p = parsePrefs(JSON.stringify({ v: 1, order: ['email', 'name'], visible: { role: true }, widths: { email: 5, name: 9999 }, density: 'compact' }));
    expect(p.order).toEqual(['email', 'name']);
    expect(p.visible).toEqual({ role: true });
    expect(p.widths).toEqual({ email: MIN_WIDTH, name: MAX_WIDTH });
    expect(p.density).toBe('compact');
  });

  it('默认：defaultHidden 不显示，fixed right 在最后', () => {
    expect(ids(emptyPrefs())).toEqual(['name', 'email', 'ops']);
  });

  it('顺序：按偏好排，fixed 列不参与排序，固定在两端', () => {
    const p = { ...emptyPrefs(), order: ['ops', 'email', 'name'], visible: { role: true } };
    expect(ids(p)).toEqual(['email', 'name', 'role', 'ops']);
  });

  it('列变更：偏好里的旧列忽略，新列追加在末尾（fixed 之前）', () => {
    const p = { ...emptyPrefs(), order: ['gone', 'email', 'name'] };
    expect(ids(p)).toEqual(['email', 'name', 'ops']);
    const withRole = { ...p, visible: { role: true } };
    expect(ids(withRole)).toEqual(['email', 'name', 'role', 'ops']);
  });

  it('hideable:false 的列不能被隐藏', () => {
    const p = { ...emptyPrefs(), visible: { name: false } };
    expect(ids(p)).toContain('name');
  });

  it('全部可隐藏列都被隐藏时，至少保留第一列', () => {
    const only: GlintColumn<Row>[] = [{ key: 'a', title: 'A' }, { key: 'b', title: 'B' }];
    const p = { ...emptyPrefs(), visible: { a: false, b: false } };
    expect(applyPrefs(only, p).map((x) => x.id)).toEqual(['a']);
  });

  it('宽度：偏好覆盖列定义，结果被夹住；没有宽度时用默认值', () => {
    const p = { ...emptyPrefs(), widths: { email: 300 } };
    const out = applyPrefs(cols, p);
    expect(out.find((x) => x.id === 'email')!.col.width).toBe(300);
    expect(out.find((x) => x.id === 'name')!.col.width).toBe(200);
    expect(clampWidth(10)).toBe(MIN_WIDTH);
    expect(clampWidth(10, 90)).toBe(90);
  });

  it('move / setVisible 返回新对象，原对象不变', () => {
    const p0 = emptyPrefs();
    const p1 = move(p0, cols, 'email', -1);
    expect(p0.order).toEqual([]);
    expect(p1.order.slice(0, 2)).toEqual(['email', 'name']);
    const p2 = setVisible(p1, cols, 'role', true);
    expect(ids(p2)).toContain('role');
    expect(setVisible(p2, cols, 'name', false).visible.name).toBeUndefined();
  });

  it('settingsRows：包含全部列，标出可否隐藏与是否固定', () => {
    const rows = settingsRows(cols, emptyPrefs());
    expect(rows.map((r) => [r.id, r.visible, r.hideable, r.fixed])).toEqual([
      ['name', true, false, false], ['email', true, true, false], ['role', false, true, false], ['ops', true, false, true],
    ]);
  });
});
