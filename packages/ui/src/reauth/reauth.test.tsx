import { useState } from 'react';
import { describe, it, expect, vi } from 'vitest';
import { act, screen, waitFor } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { renderUI } from '../../test/render';
import { ReauthModal } from './ReauthModal';
import { useReauthPrompt } from './useReauthPrompt';

describe('ReauthModal', () => {
  it('needOtp=false 不显示验证码字段', () => {
    renderUI(<ReauthModal open needOtp={false} onSubmit={async () => {}} onCancel={() => {}} />);
    expect(screen.getByLabelText('当前密码')).toBeTruthy();
    expect(screen.queryByLabelText('验证码')).toBeNull();
  });
  it('needOtp=true 显示验证码并一并提交', async () => {
    const user = userEvent.setup();
    const onSubmit = vi.fn(async () => {});
    renderUI(<ReauthModal open needOtp title="敏感操作" onSubmit={onSubmit} onCancel={() => {}} />);
    expect(screen.getByText('敏感操作')).toBeTruthy();
    await user.type(screen.getByLabelText('当前密码'), 'pw');
    await user.type(screen.getByLabelText('验证码'), '123456');
    await user.click(screen.getByRole('button', { name: /^确\s?认$/ }));
    await waitFor(() => expect(onSubmit).toHaveBeenCalledWith({ currentPassword: 'pw', otp: '123456' }));
  });
  it('必填校验：未填密码不提交', async () => {
    const user = userEvent.setup();
    const onSubmit = vi.fn(async () => {});
    renderUI(<ReauthModal open needOtp={false} onSubmit={onSubmit} onCancel={() => {}} />);
    await user.click(screen.getByRole('button', { name: /^确\s?认$/ }));
    expect(await screen.findByText('必填')).toBeTruthy();
    expect(onSubmit).not.toHaveBeenCalled();
  });
  it('onSubmit 抛错：保留弹窗并显示 Error message', async () => {
    const user = userEvent.setup();
    const onCancel = vi.fn();
    renderUI(<ReauthModal open needOtp={false} onSubmit={async () => { throw new Error('密码不正确'); }} onCancel={onCancel} />);
    await user.type(screen.getByLabelText('当前密码'), 'bad');
    await user.click(screen.getByRole('button', { name: /^确\s?认$/ }));
    expect(await screen.findByText('密码不正确')).toBeTruthy();
    expect(screen.getByLabelText('当前密码')).toBeTruthy();
    expect(onCancel).not.toHaveBeenCalled();
  });
});

function Harness({ needOtp, onResult }: { needOtp: boolean; onResult: (v: unknown) => void }) {
  const { prompt, modal } = useReauthPrompt(needOtp);
  return (<><button onClick={async () => onResult(await prompt({ title: '危险操作' }))}>go</button>{modal}</>);
}

describe('ReauthModal 补充', () => {
  it('needOtp 时验证码必填', async () => {
    const user = userEvent.setup();
    const onSubmit = vi.fn(async () => {});
    renderUI(<ReauthModal open needOtp onSubmit={onSubmit} onCancel={() => {}} />);
    await user.type(screen.getByLabelText('当前密码'), 'pw');
    await user.click(screen.getByRole('button', { name: /^确\s?认$/ }));
    expect(await screen.findByText('必填')).toBeTruthy();
    expect(onSubmit).not.toHaveBeenCalled();
  });
  it('提交中不会重复提交', async () => {
    const user = userEvent.setup();
    let release!: () => void;
    const onSubmit = vi.fn(() => new Promise<void>((r) => { release = r; }));
    renderUI(<ReauthModal open needOtp={false} onSubmit={onSubmit} onCancel={() => {}} />);
    await user.type(screen.getByLabelText('当前密码'), 'pw');
    const ok = screen.getByRole('button', { name: /^确\s?认$/ });
    await user.click(ok);
    await user.click(ok);
    await user.type(screen.getByLabelText('当前密码'), 'x{Enter}');
    expect(onSubmit).toHaveBeenCalledTimes(1);
    await act(async () => { release(); });
  });
  it('提交中禁用 Esc 关闭', async () => {
    const user = userEvent.setup();
    const onCancel = vi.fn();
    renderUI(<ReauthModal open needOtp={false} onSubmit={() => new Promise<void>(() => {})} onCancel={onCancel} />);
    await user.type(screen.getByLabelText('当前密码'), 'pw');
    await user.click(screen.getByRole('button', { name: /^确\s?认$/ }));
    await user.keyboard('{Escape}');
    expect(onCancel).not.toHaveBeenCalled();
  });
  it('抛出非 Error 值时显示通用本地化文案', async () => {
    const user = userEvent.setup();
    renderUI(<ReauthModal open needOtp={false} onSubmit={async () => { throw 'boom'; }} onCancel={() => {}} />);
    await user.type(screen.getByLabelText('当前密码'), 'pw');
    await user.click(screen.getByRole('button', { name: /^确\s?认$/ }));
    expect(await screen.findByText('验证失败，请重试')).toBeTruthy();
    expect(screen.queryByText('boom')).toBeNull();
  });
  it('重新打开后表单与错误已重置', async () => {
    const user = userEvent.setup();
    const Wrap = () => {
      const [open, setOpen] = useState(true);
      return (<><button onClick={() => setOpen(true)}>reopen</button>
        <ReauthModal open={open} needOtp={false} onSubmit={async () => { throw new Error('err1'); }} onCancel={() => setOpen(false)} /></>);
    };
    renderUI(<Wrap />);
    await user.type(screen.getByLabelText('当前密码'), 'secret');
    await user.click(screen.getByRole('button', { name: /^确\s?认$/ }));
    await screen.findByText('err1');
    await user.click(screen.getByRole('button', { name: /close/i }));
    await waitFor(() => expect(screen.queryByLabelText('当前密码')).toBeNull());
    await user.click(screen.getByText('reopen'));
    const input = (await screen.findByLabelText('当前密码')) as HTMLInputElement;
    expect(input.value).toBe('');
    expect(screen.queryByText('err1')).toBeNull();
  });
});

describe('useReauthPrompt', () => {
  it('取消返回 null', async () => {
    const user = userEvent.setup();
    const onResult = vi.fn();
    renderUI(<Harness needOtp={false} onResult={onResult} />);
    await user.click(screen.getByText('go'));
    expect(await screen.findByText('危险操作')).toBeTruthy();
    await user.click(screen.getByRole('button', { name: /close/i }));
    await waitFor(() => expect(onResult).toHaveBeenCalledWith(null));
  });
  it('提交返回凭证', async () => {
    const user = userEvent.setup();
    const onResult = vi.fn();
    renderUI(<Harness needOtp onResult={onResult} />);
    await user.click(screen.getByText('go'));
    await user.type(await screen.findByLabelText('当前密码'), 'pw');
    await user.type(screen.getByLabelText('验证码'), '654321');
    await user.click(screen.getByRole('button', { name: /^确\s?认$/ }));
    await waitFor(() => expect(onResult).toHaveBeenCalledWith({ currentPassword: 'pw', otp: '654321' }));
  });
});

type RunFn = (v: { currentPassword: string; otp?: string }) => Promise<void>;
function RunHarness({ run, onResult, onSecond }: { run?: RunFn; onResult: (v: unknown) => void; onSecond?: (v: unknown) => void }) {
  const { prompt, modal } = useReauthPrompt(false);
  return (<>
    <button onClick={async () => onResult(await prompt({ title: '危险操作', hint: '自定义提示', run }))}>go</button>
    <button onClick={async () => onSecond?.(await prompt({ title: '第二个' }))}>second</button>
    {modal}
  </>);
}

describe('useReauthPrompt run 与生命周期', () => {
  const fill = async (user: ReturnType<typeof userEvent.setup>) => {
    await user.click(screen.getByText('go'));
    await user.type(await screen.findByLabelText('当前密码'), 'pw');
    await user.click(screen.getByRole('button', { name: /^确\s?认$/ }));
  };
  it('run 抛错：弹窗保持打开并显示错误，promise 未结算', async () => {
    const user = userEvent.setup();
    const onResult = vi.fn();
    renderUI(<RunHarness run={async () => { throw new Error('密码错误（服务端）'); }} onResult={onResult} />);
    await fill(user);
    expect(await screen.findByText('密码错误（服务端）')).toBeTruthy();
    expect(screen.getByLabelText('当前密码')).toBeTruthy();
    expect(screen.getByText('自定义提示')).toBeTruthy();
    expect(onResult).not.toHaveBeenCalled();
  });
  it('run 成功：弹窗关闭并以凭证 resolve', async () => {
    const user = userEvent.setup();
    const onResult = vi.fn();
    const run = vi.fn(async () => {});
    renderUI(<RunHarness run={run} onResult={onResult} />);
    await fill(user);
    await waitFor(() => expect(onResult).toHaveBeenCalledWith({ currentPassword: 'pw' }));
    expect(run).toHaveBeenCalledWith({ currentPassword: 'pw' });
    await waitFor(() => expect(screen.queryByLabelText('当前密码')).toBeNull());
  });
  it('已有弹窗时再次 prompt 立即返回 null', async () => {
    const user = userEvent.setup();
    const onResult = vi.fn(); const onSecond = vi.fn();
    renderUI(<RunHarness onResult={onResult} onSecond={onSecond} />);
    await user.click(screen.getByText('go'));
    await screen.findByLabelText('当前密码');
    await act(async () => { screen.getByText('second').click(); });
    await waitFor(() => expect(onSecond).toHaveBeenCalledWith(null));
    expect(onResult).not.toHaveBeenCalled();
  });
  it('打开状态下卸载：pending 的 prompt 以 null 结算', async () => {
    const user = userEvent.setup();
    const onResult = vi.fn();
    const { unmount } = renderUI(<RunHarness onResult={onResult} />);
    await user.click(screen.getByText('go'));
    await screen.findByLabelText('当前密码');
    unmount();
    await waitFor(() => expect(onResult).toHaveBeenCalledWith(null));
  });
});
