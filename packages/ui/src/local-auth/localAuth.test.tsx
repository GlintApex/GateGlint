import { describe, it, expect, vi, beforeEach, afterEach } from 'vitest';
import { fireEvent, screen, waitFor, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { ApiError } from '@glintapex/auth-web';
import { DEFAULT_ME, renderUI } from '../../test/render';
import type { LocalAccount, LocalAuthClient } from './client';
import { LocalAccountsPanel } from './LocalAccountsPanel';
import { LocalInvitePage } from './LocalInvitePage';
import { LocalPasswordForm } from './LocalPasswordForm';
import { LocalResetPage } from './LocalResetPage';
import { LocalSetupPage } from './LocalSetupPage';
import { LocalSignInPage } from './LocalSignInPage';

declare global {
  interface ImportMeta { glob<T>(pattern: string, opts: { eager: true }): Record<string, T> }
}
const fail = (status: number, body: unknown) => vi.fn(async () => { throw new ApiError(status, body); });
const fake = (over: Partial<Record<keyof LocalAuthClient, unknown>> = {}) => ({
  status: vi.fn(async () => ({ setupRequired: false })), signIn: vi.fn(async () => {}), setup: vi.fn(async () => {}), resetPassword: vi.fn(async () => {}),
  inspectInvite: vi.fn(async () => ({ email: 'bob@example.com', orgName: 'Acme', expiresAt: '2030-01-01T00:00:00Z' })), acceptInvite: vi.fn(async () => {}),
  changePassword: vi.fn(async () => {}), ...over,
}) as unknown as LocalAuthClient;
const page = { logo: <i />, appName: 'Demo' };
const PASSWORD = 'correct horse battery';
const fill = async (label: string | RegExp, value: string) => { const el = screen.getByLabelText(label); await userEvent.clear(el); await userEvent.type(el, value); };
const signIn = () => userEvent.click(screen.getByRole('button', { name: /^登\s?录$/ }));

beforeEach(() => { window.history.replaceState(null, '', '/'); });
afterEach(() => { vi.restoreAllMocks(); });

describe('LocalSignInPage', () => {
  const login = async (client: LocalAuthClient, locale?: 'en') => {
    const onSignedIn = vi.fn();
    renderUI(<LocalSignInPage {...page} client={client} onSignedIn={onSignedIn} />, { me: null, locale });
    if (!locale) { await fill('邮箱', 'a@example.com'); await fill('密码', 'pw'); await signIn(); }
    return onSignedIn;
  };
  it('自动填充属性正确；登录后回到 returnTo', async () => {
    window.history.replaceState(null, '', '/login?returnTo=%2Fzh%2Fp%2F1%3Fa%3D1');
    const client = fake();
    const done = await login(client);
    expect(screen.getByLabelText('邮箱').getAttribute('autocomplete')).toBe('username');
    expect(screen.getByLabelText('密码').getAttribute('autocomplete')).toBe('current-password');
    expect(client.signIn).toHaveBeenCalledWith({ email: 'a@example.com', password: 'pw' });
    expect(done).toHaveBeenCalledWith('/zh/p/1?a=1');
  });
  it.each(['https://evil.example', '//evil.example', '/\\evil.example', 'javascript:alert(1)'])('returnTo 为站外地址 %s 时回首页', async (to) => {
    window.history.replaceState(null, '', `/login?returnTo=${encodeURIComponent(to)}`);
    expect(await login(fake())).toHaveBeenCalledWith('/');
  });
  it('账号或密码不对：同一句提示、读屏播报、焦点回到密码框、不跳转', async () => {
    const done = await login(fake({ signIn: fail(401, { error: 'invalid_credentials' }) }));
    expect((await screen.findByRole('alert')).textContent).toBe('邮箱或密码不正确');
    expect(document.activeElement).toBe(screen.getByLabelText('密码'));
    expect(done).not.toHaveBeenCalled();
  });
  it.each([[42, '42秒'], [61, '2分钟'], [900, '15分钟']])('尝试过多：%s 秒显示为 %s', async (retryAfterSec, text) => {
    await login(fake({ signIn: fail(429, { error: 'too_many_attempts', retryAfterSec }) }));
    expect((await screen.findByRole('alert')).textContent?.replace(/\s/g, '')).toContain(text);
  });
  it('认不出的错误不显示原始内容；断网有单独提示', async () => {
    await login(fake({ signIn: fail(500, { error: 'boom_internal' }) }));
    expect((await screen.findByRole('alert')).textContent).toBe('操作没有完成，请稍后重试');
  });
  it('还没有管理员时提示去初始化；英文文案', async () => {
    await login(fake({ status: vi.fn(async () => ({ setupRequired: true })) }), 'en');
    expect(await screen.findByText(/There is no administrator yet/)).toBeTruthy();
  });
});

describe('链接页面的一次性码', () => {
  it('读完立刻从地址栏去掉（保留其它参数）；只交给接口，不写存储，也不出现在页面里', async () => {
    window.history.replaceState(null, '', '/zh/invite?x=1#code=SECRET');
    const client = fake();
    renderUI(<LocalInvitePage {...page} signInHref="/login" client={client} />, { me: null });
    expect(window.location.href).toMatch(/\/zh\/invite\?x=1$/);
    await screen.findByRole('heading', { name: '加入 Acme' });
    expect(client.inspectInvite).toHaveBeenCalledWith('SECRET');
    expect(JSON.stringify({ ...window.localStorage, ...window.sessionStorage })).not.toContain('SECRET');
    expect(document.body.innerHTML).not.toContain('SECRET');
  });
  it('放在查询参数里的码不认', async () => {
    window.history.replaceState(null, '', '/reset?code=SECRET');
    renderUI(<LocalResetPage {...page} signInHref="/login" client={fake()} />, { me: null });
    expect(await screen.findByRole('heading', { name: '链接不完整' })).toBeTruthy();
  });
  it('同一标签页打开另一个链接：换用新的码', async () => {
    window.history.replaceState(null, '', '/invite#code=OLD');
    const client = fake({ inspectInvite: vi.fn(async (c: string) => { if (c === 'OLD') throw new ApiError(410, { error: 'code_invalid' }); return { email: 'b@example.com', orgName: 'New', expiresAt: '' }; }) });
    renderUI(<LocalInvitePage {...page} signInHref="/login" client={client} />, { me: null });
    const old = await screen.findByRole('heading', { name: '链接已失效' });
    expect(document.activeElement?.contains(old)).toBe(true);
    expect(screen.getByRole('link', { name: '去登录' }).getAttribute('href')).toBe('/login');
    window.location.hash = '#code=NEW';
    expect(await screen.findByRole('heading', { name: '加入 New' })).toBeTruthy();
    expect(window.location.hash).toBe('');
  });
  it('切换语言时把码带到新页面的 # 之后', async () => {
    window.history.replaceState(null, '', '/zh/reset#code=SECRET');
    renderUI(<LocalResetPage {...page} signInHref="/login" client={fake()} />, { me: null });
    await screen.findByRole('heading', { name: '设置新密码' });
    const original = window.location;
    const set = vi.fn();
    Object.defineProperty(window, 'location', { configurable: true, value: { pathname: '/zh/reset', search: '', hash: '', set href(v: string) { set(v); } } });
    try {
      fireEvent.click(screen.getByRole('button', { name: /语言/ }));
      fireEvent.click(await screen.findByRole('menuitem', { name: /English/ }));
      expect(set).toHaveBeenCalledWith('/en/reset#code=SECRET');
    } finally { Object.defineProperty(window, 'location', { configurable: true, value: original }); }
  });
  it('邀请信息读取失败（非失效）可以重试', async () => {
    window.history.replaceState(null, '', '/invite#code=C');
    const inspectInvite = vi.fn().mockRejectedValueOnce(new ApiError(0, null)).mockResolvedValue({ email: 'b@example.com', orgName: 'Acme', expiresAt: '' });
    renderUI(<LocalInvitePage {...page} signInHref="/login" client={fake({ inspectInvite })} />, { me: null });
    expect((await screen.findByRole('alert')).textContent).toContain('无法连接服务器');
    await userEvent.click(screen.getByRole('button', { name: /重\s?试/ }));
    expect(await screen.findByRole('heading', { name: '加入 Acme' })).toBeTruthy();
  });
  it('初始化：密码太短、两次不一致在提交前提示；链接失效时说明怎么办', async () => {
    window.history.replaceState(null, '', '/setup#code=C');
    const client = fake({ setup: fail(410, { error: 'code_invalid' }) });
    renderUI(<LocalSetupPage {...page} signInHref="/login" client={client} />, { me: null });
    await screen.findByRole('heading', { name: '创建管理员账号' });
    await fill('邮箱', 'a@example.com'); await fill('名称', 'Ann'); await fill('密码', 'short'); await fill('确认密码', 'other');
    await userEvent.click(screen.getByRole('button', { name: '创建账号' }));
    expect(await screen.findByText('密码太短，至少需要 10 个字符')).toBeTruthy();
    expect(screen.getByText('两次输入的密码不一致')).toBeTruthy();
    expect(client.setup).not.toHaveBeenCalled();
    await fill('密码', PASSWORD); await fill('确认密码', PASSWORD);
    await userEvent.click(screen.getByRole('button', { name: '创建账号' }));
    expect(await screen.findByText(/请在服务器上重新生成/)).toBeTruthy();
  });
});

describe('文案', () => {
  const files = import.meta.glob<{ default: { glint: { localAuth: Record<string, unknown> } } }>('../../messages/*.json', { eager: true });
  const keys = (o: object): string[] => Object.entries(o).flatMap(([k, v]) => (typeof v === 'string' ? [k] : keys(v as object).map((x) => `${k}.${x}`))).sort();
  it('7 种语言都齐全', () => {
    const all = Object.entries(files).map(([f, m]) => [f, keys(m.default.glint.localAuth)] as const);
    expect(all).toHaveLength(7);
    for (const [f, k] of all) expect(k, f).toEqual(all[0]![1]);
  });
});

describe('LocalPasswordForm', () => {
  it('当前密码不对时焦点回到该框；成功后清空', async () => {
    const changePassword = vi.fn().mockRejectedValueOnce(new ApiError(400, { error: 'invalid_current_password' })).mockResolvedValue(undefined);
    renderUI(<LocalPasswordForm client={fake({ changePassword })} />);
    await fill('当前密码', 'wrong'); await fill('新密码', PASSWORD); await fill('确认密码', PASSWORD);
    await userEvent.click(screen.getByRole('button', { name: '修改密码' }));
    expect((await screen.findByRole('alert')).textContent).toBe('当前密码不正确');
    expect(document.activeElement).toBe(screen.getByLabelText('当前密码'));
    await userEvent.click(screen.getByRole('button', { name: '修改密码' }));
    expect(await screen.findByText(/密码已修改/)).toBeTruthy();
    expect((screen.getByLabelText('新密码') as HTMLInputElement).value).toBe('');
    expect(changePassword).toHaveBeenLastCalledWith({ currentPassword: 'wrong', newPassword: PASSWORD });
  });
});

describe('LocalAccountsPanel', () => {
  const me = DEFAULT_ME.user;
  const acc = (id: string, role: 'admin' | 'member', disabled = false): LocalAccount => ({ id, userId: `u-${id}`, email: `${id}@example.com`, name: id, role, disabled, lastLoginAt: '2026-12-30T00:00:00Z' });
  const ann: LocalAccount = { ...acc(me.glintId, 'admin'), email: me.email, name: me.name };
  const admin = (accounts: LocalAccount[], over = {}) => fake({ listAccounts: vi.fn(async () => accounts), listInvites: vi.fn(async () => []), disableAccount: vi.fn(async () => {}), setRole: vi.fn(async () => {}), ...over });

  it('最后一个管理员：说明原因，停用与角色不可用；停用的管理员不算数', async () => {
    renderUI(<LocalAccountsPanel client={admin([ann, acc('old', 'admin', true), acc('bob', 'member')])} />);
    expect(await screen.findAllByText(/这是唯一可用的管理员/)).toHaveLength(1);
    const off = screen.getByRole('button', { name: `停用 ${me.email}` }) as HTMLButtonElement;
    expect(off.disabled).toBe(true);
    expect(document.getElementById(off.getAttribute('aria-describedby')!)?.textContent).toMatch(/唯一可用的管理员/);
    expect((screen.getByRole('button', { name: '停用 bob@example.com' }) as HTMLButtonElement).disabled).toBe(false);
    expect(screen.queryByRole('button', { name: '生成重置链接 old@example.com' })).toBeNull();
  });
  it('页面显示期间别人先改了：服务端返回 last_admin 也显示同一句说明，并刷新', async () => {
    const client = admin([ann, acc('bob', 'admin')], { disableAccount: fail(409, { error: 'last_admin' }) });
    renderUI(<LocalAccountsPanel client={client} />);
    await userEvent.click(await screen.findByRole('button', { name: '停用 bob@example.com' }));
    const dialog = await screen.findByRole('dialog');
    await userEvent.click(within(dialog).getByRole('button', { name: /^停\s?用$/ }));
    expect((await within(dialog).findByRole('alert')).textContent).toMatch(/唯一可用的管理员/);
    await waitFor(() => expect(client.listAccounts).toHaveBeenCalledTimes(2));
  });
  it('生成链接后刷新失败：链接仍然显示；关闭后从页面上消失', async () => {
    const url = 'https://app.example.com/reset#code=ONCE';
    const listAccounts = vi.fn().mockResolvedValueOnce([ann]).mockRejectedValue(new ApiError(0, null));
    renderUI(<LocalAccountsPanel client={admin([ann], { listAccounts, createInvite: vi.fn(async () => ({ id: 'i', url, expiresAt: '2030-01-01T00:00:00Z' })) })} />);
    await screen.findByText(me.email);
    await fill('邮箱', 'bob@example.com');
    await userEvent.click(screen.getByRole('button', { name: '生成邀请链接' }));
    expect(await screen.findByText(url)).toBeTruthy();
    expect(await screen.findByText(/无法连接服务器/)).toBeTruthy();
    expect(screen.getByText(url)).toBeTruthy();
    await userEvent.click(within(screen.getByRole('dialog')).getByRole('button', { name: /^完\s?成$/ }));
    await waitFor(() => expect(document.body.innerHTML).not.toContain('ONCE'));
  });
  it('没有权限时显示原因', async () => {
    renderUI(<LocalAccountsPanel client={admin([], { listAccounts: fail(403, { error: 'admin_required' }) })} />);
    expect(await screen.findByText('只有管理员可以进行此操作')).toBeTruthy();
  });
});
