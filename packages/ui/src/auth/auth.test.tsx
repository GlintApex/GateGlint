import { describe, it, expect, afterEach, vi } from 'vitest';
import { render, screen, waitFor } from '@testing-library/react';
import { renderUI } from '../../test/render';
import { AuthGate, FullPageSpin } from './AuthGate';
import { NoAccessResult } from './NoAccessResult';

describe('AuthGate', () => {
  const original = window.location;
  afterEach(() => { Object.defineProperty(window, 'location', { value: original, writable: true }); });

  it('已登录时渲染子内容', async () => {
    renderUI(<AuthGate><div>secret</div></AuthGate>);
    expect(await screen.findByText('secret')).toBeTruthy();
  });

  it('网络错误：显示可重试页，不跳转', async () => {
    const assign = { calls: 0 };
    Object.defineProperty(window, 'location', { value: { ...original, pathname: '/p', search: '', assign: () => { assign.calls++; } }, writable: true });
    renderUI(<AuthGate><div>secret</div></AuthGate>, { meStatus: 'network-error' });
    expect(await screen.findByText('暂时无法连接认证服务')).toBeTruthy();
    expect(screen.getByRole('button', { name: /^重\s?试$/ })).toBeTruthy();
    expect(screen.queryByText('secret')).toBeNull();
    expect(assign.calls).toBe(0);
  });

  it('5xx 同样显示重试页：不渲染受保护内容，不跳转', async () => {
    const assign = vi.fn();
    Object.defineProperty(window, 'location', { value: { ...original, pathname: '/p', search: '', assign }, writable: true });
    renderUI(<AuthGate><div>secret</div></AuthGate>, { meStatus: 503 });
    expect(await screen.findByText('暂时无法连接认证服务')).toBeTruthy();
    expect(screen.queryByText('secret')).toBeNull();
    expect(assign).not.toHaveBeenCalled();
  });

  it('未登录：只跳转一次且带 returnTo，不渲染子内容', async () => {
    // auth-web 的「只跳转一次」保护是模块级状态且未公开重置函数：重置模块注册表后重新导入，保证本用例拿到全新的 auth-web
    vi.resetModules();
    const { renderUI: freshRender } = await import('../../test/render');
    const { AuthGate: FreshGate } = await import('./AuthGate');
    const assign = vi.fn();
    Object.defineProperty(window, 'location', { value: { ...original, pathname: '/p', search: '?q=1', assign }, writable: true });
    freshRender(<FreshGate><div>secret</div></FreshGate>, { me: null });
    expect(await screen.findByText('正在跳转登录…')).toBeTruthy();
    expect(screen.queryByText('secret')).toBeNull();
    await waitFor(() => expect(assign).toHaveBeenCalledTimes(1));
    expect(assign).toHaveBeenCalledWith(`/auth/login?returnTo=${encodeURIComponent('/p?q=1')}`);
    await new Promise((r) => setTimeout(r, 20));
    expect(assign).toHaveBeenCalledTimes(1);
  });
});

describe('FullPageSpin', () => {
  it('作为 status 区域向读屏播报', () => {
    render(<FullPageSpin tip="加载中" />);
    const region = screen.getByRole('status');
    expect(region.getAttribute('aria-live')).toBe('polite');
    expect(region.textContent).toContain('加载中');
  });
});

describe('NoAccessResult', () => {
  it('显示无开通提示与 extra', () => {
    renderUI(<NoAccessResult extra={<button>back</button>} />);
    expect(screen.getByText('你还没有开通此应用')).toBeTruthy();
    expect(screen.getByText('back')).toBeTruthy();
  });
});
