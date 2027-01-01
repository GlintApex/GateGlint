import { describe, it, expect, afterEach, vi } from 'vitest';
import { screen, fireEvent } from '@testing-library/react';
import { renderUI } from '../../test/render';
import { SignInLanding } from './SignInLanding';

const original = window.location;
function setLocation(search: string) {
  const assign = vi.fn();
  Object.defineProperty(window, 'location', { value: { ...original, pathname: '/', search, assign }, writable: true });
  return assign;
}
const landing = <SignInLanding logo={<span>LOGO</span>} appName="Demo" tagline="一句话介绍" footer={<span>FOOT</span>} />;
const signInBtn = () => screen.getByRole('button', { name: /^使用 Glint ID 登\s?录$/ });

describe('SignInLanding', () => {
  afterEach(() => { Object.defineProperty(window, 'location', { value: original, writable: true }); });

  it('渲染品牌、介绍、页脚与登录按钮；未登录下不自动跳转', async () => {
    const assign = setLocation('');
    renderUI(landing, { me: null });
    expect(screen.getByText('LOGO')).toBeTruthy();
    expect(screen.getByRole('heading', { name: 'Demo' })).toBeTruthy();
    expect(screen.getByText('一句话介绍')).toBeTruthy();
    expect(screen.getByText('FOOT')).toBeTruthy();
    expect(signInBtn()).toBeTruthy();
    await new Promise((r) => setTimeout(r, 20));
    expect(assign).not.toHaveBeenCalled();
  });

  it('英文文案', () => {
    setLocation('');
    renderUI(landing, { me: null, locale: 'en' });
    expect(screen.getByRole('button', { name: 'Sign in with Glint ID' })).toBeTruthy();
  });

  it('未传 footer 时用默认页脚文案', () => {
    setLocation('');
    renderUI(<SignInLanding logo={null} appName="Demo" tagline="t" />, { me: null });
    expect(screen.getByText('由 Glint ID 提供统一登录')).toBeTruthy();
  });

  it('footer={null} 时不渲染页脚', () => {
    setLocation('');
    renderUI(<SignInLanding logo={null} appName="Demo" tagline="t" footer={null} />, { me: null });
    expect(screen.queryByText('由 Glint ID 提供统一登录')).toBeNull();
    expect(document.querySelector('footer')).toBeNull();
  });

  it('locales 透传给语言选择（默认 zh / en；传入时按传入列表）', async () => {
    setLocation('');
    const { unmount } = renderUI(landing, { me: null });
    fireEvent.click(screen.getByRole('button', { name: /语言/ }));
    expect((await screen.findAllByRole('menuitem'))).toHaveLength(2);
    unmount();
    renderUI(<SignInLanding logo={null} appName="Demo" tagline="t" locales={['zh', 'en', 'ja']} />, { me: null });
    fireEvent.click(screen.getByRole('button', { name: /语言/ }));
    expect((await screen.findAllByRole('menuitem'))).toHaveLength(3);
  });

  it('点击以 URL 中的 returnTo 登录', () => {
    const assign = setLocation(`?returnTo=${encodeURIComponent('/p/x/builds/1')}`);
    renderUI(landing, { me: null });
    fireEvent.click(signInBtn());
    expect(assign).toHaveBeenCalledWith(`/auth/login?returnTo=${encodeURIComponent('/p/x/builds/1')}`);
  });

  it('无 returnTo 时回 /；恶意 returnTo 被清洗为 /', () => {
    const a1 = setLocation('');
    const { unmount } = renderUI(landing, { me: null });
    fireEvent.click(signInBtn());
    expect(a1).toHaveBeenCalledWith(`/auth/login?returnTo=${encodeURIComponent('/')}`);
    unmount();
    const a2 = setLocation(`?returnTo=${encodeURIComponent('//evil.com')}`);
    renderUI(landing, { me: null });
    fireEvent.click(signInBtn());
    expect(a2).toHaveBeenCalledWith(`/auth/login?returnTo=${encodeURIComponent('/')}`);
  });

  it('右上角提供语言选择与主题切换', () => {
    setLocation('');
    renderUI(landing, { me: null });
    expect(screen.getByRole('button', { name: /语言/ })).toBeTruthy();
    expect(screen.getByRole('radiogroup')).toBeTruthy();
  });
});
