import { describe, it, expect, vi } from 'vitest';
import { useState } from 'react';
import { screen, waitFor, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { renderUI } from '../../test/render';
import { MembersTable, type MemberRow } from './MembersTable';
import { colorFromSeed } from '../primitives/Avatar';
import { MemberPicker, type CandidateMember } from './MemberPicker';

/** 在已展开的下拉中点击文本完全一致的选项 */
async function pickOption(text: string): Promise<void> {
  const el = await waitFor(() => {
    const n = [...document.querySelectorAll('.ant-select-item-option-content')].find((e) => e.textContent === text);
    if (!n) throw new Error(`option ${text} not found`);
    return n;
  });
  await userEvent.click(el);
}

function deferred<T>(): { promise: Promise<T>; resolve: (v: T) => void; reject: (e: unknown) => void } {
  let resolve!: (v: T) => void;
  let reject!: (e: unknown) => void;
  const promise = new Promise<T>((res, rej) => { resolve = res; reject = rej; });
  return { promise, resolve, reject };
}

const A: CandidateMember = { sub: 's1', email: 'a@example.com', name: 'A' };
const C: CandidateMember = { sub: 's2', email: 'c@example.com', name: 'C' };
const ADD_FROM_ORG = '从组织添加成员';

const ROLES = [{ value: 'member', label: '成员' }, { value: 'admin', label: '管理员' }];
const ROWS: MemberRow[] = [
  { id: 'm1', glintId: 'g-a', email: 'a@example.com', name: 'A', role: 'admin' },
  { id: 'm2', glintId: 'g-b', email: 'b@example.com', name: 'B', role: 'member', inherited: true },
];

describe('MembersTable', () => {
  it('显示成员；继承成员只读', async () => {
    renderUI(<MembersTable members={ROWS} roleOptions={ROLES} canManage onChangeRole={vi.fn()} onRemove={vi.fn()} />);
    expect(await screen.findByText('a@example.com')).toBeTruthy();
    const inheritedRow = screen.getByText('b@example.com').closest('tr')!;
    expect(within(inheritedRow).getByText('继承')).toBeTruthy();
    expect(within(inheritedRow).queryByRole('button', { name: /^移\s?除$/ })).toBeNull();
  });

  it('头像：有 avatarUrl 显示图片；颜色 seed 取 glintId 而不是 App 本地主键 id', async () => {
    const rows: MemberRow[] = [
      { id: 'local-1', glintId: 'g-1', email: 'p@example.com', name: 'Pic', role: 'member', avatarUrl: 'https://example.com/p.png' },
      { id: 'local-2', glintId: 'g-quinn', email: 'q@example.com', name: 'Quinn', role: 'member' },
    ];
    renderUI(<MembersTable members={rows} roleOptions={ROLES} canManage={false} onChangeRole={vi.fn()} onRemove={vi.fn()} />);
    const picRow = (await screen.findByText('p@example.com')).closest('tr')!;
    expect(picRow.querySelector('img')?.getAttribute('src')).toBe('https://example.com/p.png');
    const qRow = screen.getByText('q@example.com').closest('tr')!;
    const fallback = qRow.querySelector('[aria-hidden="true"]') as HTMLElement;
    expect(colorFromSeed('g-quinn')).not.toBe(colorFromSeed('local-2')); // 前提：两个 seed 的颜色不同，断言才有区分度
    const ref = document.createElement('span');
    ref.style.background = colorFromSeed('g-quinn'); // 经同一套 CSS 规范化（十六进制 → rgb）后比较
    expect(fallback.style.background).toBe(ref.style.background);
  });

  it('移除需要确认，失败时提示错误', async () => {
    const onRemove = vi.fn().mockRejectedValue(new Error('boom'));
    renderUI(<MembersTable members={ROWS} roleOptions={ROLES} canManage onChangeRole={vi.fn()} onRemove={onRemove} />);
    const row = (await screen.findByText('a@example.com')).closest('tr')!;
    await userEvent.click(within(row).getByRole('button', { name: /^移\s?除$/ }));
    await userEvent.click(await screen.findByRole('button', { name: /^确\s?认$/ }));
    await waitFor(() => expect(onRemove).toHaveBeenCalledWith(ROWS[0]));
    expect(await screen.findByText('操作失败：boom')).toBeTruthy();
  });

  it('onRemove 返回 false（用户中途取消）时不显示「已移除」提示', async () => {
    const onRemove = vi.fn().mockResolvedValue(false);
    renderUI(<MembersTable members={ROWS} roleOptions={ROLES} canManage onChangeRole={vi.fn()} onRemove={onRemove} />);
    const row = (await screen.findByText('a@example.com')).closest('tr')!;
    await userEvent.click(within(row).getByRole('button', { name: /^移\s?除$/ }));
    await userEvent.click(await screen.findByRole('button', { name: /^确\s?认$/ }));
    await waitFor(() => expect(onRemove).toHaveBeenCalled());
    expect(screen.queryByText('已移除')).toBeNull();
  });

  it('source 槽位在可编辑行、继承行、只读表中都渲染', async () => {
    const rows: MemberRow[] = [
      { ...ROWS[0], source: <span data-testid="src-m1">应用开关</span> },
      { ...ROWS[1], source: <span data-testid="src-m2">继承来源</span> },
    ];
    const r = renderUI(<MembersTable members={rows} roleOptions={ROLES} canManage onChangeRole={vi.fn()} onRemove={vi.fn()} />);
    const editableRow = (await screen.findByText('a@example.com')).closest('tr')!;
    expect(within(editableRow).getByTestId('src-m1')).toBeTruthy();
    expect(within(editableRow).getByRole('combobox')).toBeTruthy(); // 确认确实是可编辑分支
    expect(within(screen.getByText('b@example.com').closest('tr')!).getByTestId('src-m2')).toBeTruthy();
    r.unmount();
    renderUI(<MembersTable members={rows} roleOptions={ROLES} canManage={false} onChangeRole={vi.fn()} onRemove={vi.fn()} />);
    expect(await screen.findByTestId('src-m1')).toBeTruthy();
  });

  it('readOnly 行：不可编辑、没有移除、不显示继承标签，source 仍渲染', async () => {
    const rows: MemberRow[] = [...ROWS, { id: 'm3', glintId: 'g-o', email: 'o@example.com', name: 'O', role: 'admin', readOnly: true, source: <span data-testid="src-m3">所有者</span> }];
    renderUI(<MembersTable members={rows} roleOptions={ROLES} canManage onChangeRole={vi.fn()} onRemove={vi.fn()} />);
    const row = (await screen.findByText('o@example.com')).closest('tr')!;
    expect(within(row).getByText('管理员')).toBeTruthy();
    expect(within(row).queryByRole('combobox')).toBeNull();
    expect(within(row).queryByText('继承')).toBeNull();
    expect(within(row).queryByRole('button', { name: /^移\s?除$/ })).toBeNull();
    expect(within(row).getByTestId('src-m3')).toBeTruthy();
    // 普通行仍可编辑
    expect(within(screen.getByText('a@example.com').closest('tr')!).getByRole('combobox')).toBeTruthy();
  });

  it('行内角色选择有可访问名称；修改中禁用，完成后恢复', async () => {
    const d = deferred<void>();
    const onChangeRole = vi.fn().mockReturnValue(d.promise);
    renderUI(<MembersTable members={ROWS} roleOptions={ROLES} canManage onChangeRole={onChangeRole} onRemove={vi.fn()} />);
    const select = await screen.findByRole('combobox', { name: '角色 a@example.com' });
    await userEvent.click(select);
    await pickOption('成员');
    expect(onChangeRole).toHaveBeenCalledWith(ROWS[0], 'member');
    await waitFor(() => expect(screen.getByRole('combobox', { name: '角色 a@example.com' }).hasAttribute('disabled')).toBe(true));
    d.resolve();
    await waitFor(() => expect(screen.getByRole('combobox', { name: '角色 a@example.com' }).hasAttribute('disabled')).toBe(false));
  });

  it('修改角色失败时提示错误并恢复可编辑', async () => {
    const onChangeRole = vi.fn().mockRejectedValue(new Error('nope'));
    renderUI(<MembersTable members={ROWS} roleOptions={ROLES} canManage onChangeRole={onChangeRole} onRemove={vi.fn()} />);
    await userEvent.click(await screen.findByRole('combobox', { name: '角色 a@example.com' }));
    await pickOption('成员');
    expect(await screen.findByText('操作失败：nope')).toBeTruthy();
    expect(screen.getByRole('combobox', { name: '角色 a@example.com' }).hasAttribute('disabled')).toBe(false);
  });

  it('canManage=false 时没有操作按钮', async () => {
    renderUI(<MembersTable members={ROWS} roleOptions={ROLES} canManage={false} onChangeRole={vi.fn()} onRemove={vi.fn()} />);
    await screen.findByText('a@example.com');
    expect(screen.queryByRole('button', { name: /^移\s?除$/ })).toBeNull();
  });
});

describe('MemberPicker', () => {
  it('列出未在作用域内的组织成员并添加', async () => {
    const loadCandidates = vi.fn().mockResolvedValue([A, C]);
    const onAdd = vi.fn().mockResolvedValue(undefined);
    renderUI(<MemberPicker loadCandidates={loadCandidates} excludeSubs={['s1']} roleOptions={ROLES} onAdd={onAdd} />);
    await userEvent.click(screen.getByRole('button', { name: ADD_FROM_ORG }));
    await waitFor(() => expect(loadCandidates).toHaveBeenCalled());
    const dialog = await screen.findByRole('dialog');
    await userEvent.click(within(dialog).getByRole('combobox', { name: '搜索组织成员' }));
    // 先确认下拉已展开且有选项，再断言被排除者不在其中
    const c = await screen.findByText(/c@example\.com/);
    expect(screen.queryByText(/a@example\.com/)).toBeNull();
    await userEvent.click(c);
    await userEvent.click(within(dialog).getByRole('button', { name: /^添\s?加$/ }));
    await waitFor(() => expect(onAdd).toHaveBeenCalledWith('s2', 'member'));
  });

  it('excludeSubs 在渲染期生效：弹窗打开后变化也会更新候选', async () => {
    function Harness() {
      const [exclude, setExclude] = useState<string[]>([]);
      return (
        <>
          <button onClick={() => setExclude(['s1'])}>exclude-a</button>
          <MemberPicker loadCandidates={async () => [A, C]} excludeSubs={exclude} roleOptions={ROLES} onAdd={vi.fn()} />
        </>
      );
    }
    renderUI(<Harness />);
    await userEvent.click(screen.getByRole('button', { name: ADD_FROM_ORG }));
    const dialog = await screen.findByRole('dialog');
    await userEvent.click(within(dialog).getByRole('combobox', { name: '搜索组织成员' }));
    expect(await screen.findByText(/a@example\.com/)).toBeTruthy();
    screen.getByText('exclude-a').click();
    await waitFor(() => expect(screen.queryByText(/a@example\.com/)).toBeNull());
    expect(screen.getByText(/c@example\.com/)).toBeTruthy();
  });

  it('重新打开时先清空旧候选', async () => {
    const second = deferred<CandidateMember[]>();
    const loadCandidates = vi.fn().mockResolvedValueOnce([A]).mockReturnValueOnce(second.promise);
    renderUI(<MemberPicker loadCandidates={loadCandidates} roleOptions={ROLES} onAdd={vi.fn()} />);
    await userEvent.click(screen.getByRole('button', { name: ADD_FROM_ORG }));
    let dialog = await screen.findByRole('dialog');
    await userEvent.click(within(dialog).getByRole('combobox', { name: '搜索组织成员' }));
    expect(await screen.findByText(/a@example\.com/)).toBeTruthy();
    await userEvent.click(within(dialog).getByRole('button', { name: /^取\s?消$/ }));
    await userEvent.click(screen.getByRole('button', { name: ADD_FROM_ORG }));
    await waitFor(() => expect(loadCandidates).toHaveBeenCalledTimes(2));
    dialog = await screen.findByRole('dialog');
    await userEvent.click(within(dialog).getByRole('combobox', { name: '搜索组织成员' }));
    expect(screen.queryByText(/a@example\.com/)).toBeNull();
    second.resolve([C]);
    expect(await screen.findByText(/c@example\.com/)).toBeTruthy();
  });

  it('乱序返回：只采用最后一次加载的结果与 loading 状态', async () => {
    const first = deferred<CandidateMember[]>();
    const second = deferred<CandidateMember[]>();
    const loadCandidates = vi.fn().mockReturnValueOnce(first.promise).mockReturnValueOnce(second.promise);
    renderUI(<MemberPicker loadCandidates={loadCandidates} roleOptions={ROLES} onAdd={vi.fn()} />);
    await userEvent.click(screen.getByRole('button', { name: ADD_FROM_ORG }));
    let dialog = await screen.findByRole('dialog');
    await userEvent.click(within(dialog).getByRole('button', { name: /^取\s?消$/ }));
    await userEvent.click(screen.getByRole('button', { name: ADD_FROM_ORG }));
    await waitFor(() => expect(loadCandidates).toHaveBeenCalledTimes(2));
    dialog = await screen.findByRole('dialog');
    // 旧请求先回来：结果与 loading 复位都应被忽略
    first.resolve([A]);
    await new Promise((r) => setTimeout(r, 20));
    expect(dialog.querySelector('.ant-select-loading')).toBeTruthy();
    second.resolve([C]);
    await waitFor(() => expect(dialog.querySelector('.ant-select-loading')).toBeNull());
    await userEvent.click(within(dialog).getByRole('combobox', { name: '搜索组织成员' }));
    expect(await screen.findByText(/c@example\.com/)).toBeTruthy();
    expect(screen.queryByText(/a@example\.com/)).toBeNull();
  });

  it('加载候选失败时提示错误', async () => {
    renderUI(<MemberPicker loadCandidates={vi.fn().mockRejectedValue(new Error('gate down'))} roleOptions={ROLES} onAdd={vi.fn()} />);
    await userEvent.click(screen.getByRole('button', { name: ADD_FROM_ORG }));
    expect(await screen.findByText('操作失败：gate down')).toBeTruthy();
  });

  it('添加失败时提示错误，弹窗保持打开', async () => {
    const onAdd = vi.fn().mockRejectedValue(new Error('denied'));
    renderUI(<MemberPicker loadCandidates={vi.fn().mockResolvedValue([C])} roleOptions={ROLES} onAdd={onAdd} />);
    await userEvent.click(screen.getByRole('button', { name: ADD_FROM_ORG }));
    const dialog = await screen.findByRole('dialog');
    await userEvent.click(within(dialog).getByRole('combobox', { name: '搜索组织成员' }));
    await userEvent.click(await screen.findByText(/c@example\.com/));
    await userEvent.click(within(dialog).getByRole('button', { name: /^添\s?加$/ }));
    expect(await screen.findByText('操作失败：denied')).toBeTruthy();
    expect(screen.getByRole('dialog')).toBeTruthy();
    expect(screen.queryByText('已添加')).toBeNull();
  });

  it('邀请失败时提示错误，保留已填邮箱', async () => {
    const onInvite = vi.fn().mockRejectedValue(new Error('quota'));
    renderUI(<MemberPicker loadCandidates={vi.fn().mockResolvedValue([])} roleOptions={ROLES} onAdd={vi.fn()} onInvite={onInvite} />);
    await userEvent.click(screen.getByRole('button', { name: '邀请新成员' }));
    const dialog = await screen.findByRole('dialog');
    await userEvent.type(within(dialog).getByLabelText('邮箱'), 'new@example.com');
    await userEvent.click(within(dialog).getByRole('button', { name: '发送邀请' }));
    expect(await screen.findByText('操作失败：quota')).toBeTruthy();
    expect((within(dialog).getByLabelText('邮箱') as HTMLInputElement).value).toBe('new@example.com');
  });

  it('没有 onInvite 时不显示邀请按钮；有则可邀请', async () => {
    const r = renderUI(<MemberPicker loadCandidates={vi.fn().mockResolvedValue([])} roleOptions={ROLES} onAdd={vi.fn()} />);
    expect(screen.queryByRole('button', { name: '邀请新成员' })).toBeNull();
    r.unmount();
    const onInvite = vi.fn().mockResolvedValue(undefined);
    renderUI(<MemberPicker loadCandidates={vi.fn().mockResolvedValue([])} roleOptions={ROLES} onAdd={vi.fn()} onInvite={onInvite} />);
    await userEvent.click(screen.getByRole('button', { name: '邀请新成员' }));
    const dialog = await screen.findByRole('dialog');
    await userEvent.type(within(dialog).getByLabelText('邮箱'), 'new@example.com');
    await userEvent.click(within(dialog).getByRole('button', { name: '发送邀请' }));
    await waitFor(() => expect(onInvite).toHaveBeenCalledWith('new@example.com', 'member'));
  });
});

describe('MemberPicker disabled', () => {
  it('disabled 时「从组织添加」与「邀请」按钮不可用，不加载候选', async () => {
    const load = vi.fn().mockResolvedValue([A]);
    renderUI(<MemberPicker loadCandidates={load} roleOptions={ROLES} onAdd={vi.fn()} onInvite={vi.fn()} disabled />);
    const add = screen.getByRole('button', { name: ADD_FROM_ORG }) as HTMLButtonElement;
    expect(add.disabled).toBe(true);
    expect((screen.getByRole('button', { name: '邀请新成员' }) as HTMLButtonElement).disabled).toBe(true);
    await userEvent.click(add).catch(() => {});
    expect(load).not.toHaveBeenCalled();
  });
});

describe('新视觉', () => {
  it('MembersTable 用 UserCell：头像、姓名与邮箱在同一单元格', async () => {
    const rows: MemberRow[] = [{ id: 'm1', glintId: 'g-alice', email: 'a@example.com', name: 'Alice', role: 'admin' }];
    renderUI(<MembersTable members={rows} roleOptions={ROLES} canManage onChangeRole={vi.fn()} onRemove={vi.fn()} />);
    const cell = (await screen.findByText('a@example.com')).closest('td')!;
    expect(within(cell).getByText('Alice')).toBeTruthy();
    expect(within(cell).getByText('A')).toBeTruthy(); // 头像首字母回退
  });

  it('只读行的角色用 RoleTag 展示（App 提供的标签文案优先）', async () => {
    const rows: MemberRow[] = [{ id: 'm9', glintId: 'g-o', email: 'o@example.com', name: 'O', role: 'owner', readOnly: true }];
    renderUI(<MembersTable members={rows} roleOptions={[{ value: 'owner', label: '拥有者' }]} canManage onChangeRole={vi.fn()} onRemove={vi.fn()} />);
    const tag = (await screen.findByText('拥有者')).closest('.ant-tag');
    expect(tag).toBeTruthy();
  });

  it('候选下拉用 UserCell 展示姓名与邮箱', async () => {
    renderUI(<MemberPicker loadCandidates={async () => [{ ...A, name: 'Alice' }]} roleOptions={ROLES} onAdd={vi.fn()} />);
    await userEvent.click(screen.getByRole('button', { name: ADD_FROM_ORG }));
    const dialog = await screen.findByRole('dialog');
    await userEvent.click(within(dialog).getByRole('combobox', { name: '搜索组织成员' }));
    const opt = (await screen.findByText('a@example.com')).closest('.ant-select-item-option')!;
    expect(within(opt as HTMLElement).getByText('Alice')).toBeTruthy();
  });
});

describe('P7 增强（向后兼容）', () => {
  const B: CandidateMember = { sub: 's3', email: 'b@example.com', name: 'B', existingAccess: '已是 studio reviewer' };

  it('MemberPicker multiple：多选后一次 onAddMany；候选行显示现有访问', async () => {
    const onAddMany = vi.fn().mockResolvedValue(undefined);
    renderUI(<MemberPicker multiple loadCandidates={async () => [A, B]} roleOptions={ROLES} onAdd={vi.fn()} onAddMany={onAddMany} />);
    await userEvent.click(screen.getByRole('button', { name: ADD_FROM_ORG }));
    await userEvent.click(await screen.findByLabelText('搜索组织成员'));
    expect(await screen.findByText('已是 studio reviewer')).toBeTruthy();
    await userEvent.click((await screen.findByText('a@example.com')).closest('.ant-select-item-option')!);
    await userEvent.click((await screen.findByText('b@example.com')).closest('.ant-select-item-option')!);
    await userEvent.click(screen.getByRole('button', { name: /^添\s?加$/ }));
    await waitFor(() => expect(onAddMany).toHaveBeenCalledWith(['s1', 's3'], 'member'));
  });

  it('multiple 但未提供 onAddMany：逐个调用 onAdd', async () => {
    const onAdd = vi.fn().mockResolvedValue(undefined);
    renderUI(<MemberPicker multiple loadCandidates={async () => [A, C]} roleOptions={ROLES} onAdd={onAdd} />);
    await userEvent.click(screen.getByRole('button', { name: ADD_FROM_ORG }));
    await userEvent.click(await screen.findByLabelText('搜索组织成员'));
    await userEvent.click((await screen.findByText('a@example.com')).closest('.ant-select-item-option')!);
    await userEvent.click((await screen.findByText('c@example.com')).closest('.ant-select-item-option')!);
    await userEvent.click(screen.getByRole('button', { name: /^添\s?加$/ }));
    await waitFor(() => expect(onAdd).toHaveBeenCalledTimes(2));
    expect(onAdd.mock.calls.map((c) => c[0])).toEqual(['s1', 's2']);
  });

  it('comingSoonFields：显示禁用的"限定语言""到期时间"并标"即将推出"', async () => {
    renderUI(<MemberPicker loadCandidates={async () => [A]} roleOptions={ROLES} onAdd={vi.fn()} comingSoonFields={['languages', 'expires']} />);
    await userEvent.click(screen.getByRole('button', { name: ADD_FROM_ORG }));
    expect(await screen.findByText('限定语言')).toBeTruthy();
    expect(screen.getByText('到期时间')).toBeTruthy();
    expect(screen.getAllByText('即将推出').length).toBeGreaterThan(0);
    for (const el of screen.getAllByTestId('glint-coming-soon-field')) expect(el.querySelector('input, .ant-select-disabled, [aria-disabled="true"], :disabled')).toBeTruthy();
  });

  it('MembersTable：可选的来源列与 note（如"另有 studio Contributor"）', async () => {
    const rows: MemberRow[] = [{ id: 'm1', glintId: 'g-a', email: 'a@example.com', name: 'A', role: 'admin', sourceLabel: '直接授予', note: '另有 studio Contributor' }];
    renderUI(<MembersTable members={rows} roleOptions={ROLES} canManage={false} onChangeRole={vi.fn()} onRemove={vi.fn()} showSourceColumn />);
    expect(await screen.findByText('直接授予')).toBeTruthy();
    expect(screen.getByText('另有 studio Contributor')).toBeTruthy();
    expect(screen.getByRole('columnheader', { name: '来源' })).toBeTruthy();
  });
});
