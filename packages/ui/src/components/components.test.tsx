import { describe, it, expect, afterEach } from 'vitest';
import { act, screen, render } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { renderUI } from '../../test/render';
import { LocaleSwitcher, localizedPath } from './LocaleSwitcher';
import { HelpTip } from './HelpTip';
import { AppVersion } from './AppVersion';

describe('localizedPath', () => {
  it('替换已有 locale 段，保留路径与查询串', () => {
    expect(localizedPath('/zh/projects/1', '?tab=a', 'en', ['zh', 'en'])).toBe('/en/projects/1?tab=a');
    expect(localizedPath('/zh', '', 'en', ['zh', 'en'])).toBe('/en');
    expect(localizedPath('/projects', '', 'en', ['zh', 'en'])).toBe('/en/projects');
    expect(localizedPath('/zhx/a', '', 'en', ['zh', 'en'])).toBe('/en/zhx/a'); // 不误伤以 zh 开头的段
  });
  it('边界：根路径、locale 后带斜杠、未知 locale 段', () => {
    expect(localizedPath('/', '', 'en', ['zh', 'en'])).toBe('/en');
    expect(localizedPath('/zh/', '', 'en', ['zh', 'en'])).toBe('/en');
    expect(localizedPath('/fr/a', '', 'en', ['zh', 'en'])).toBe('/en/fr/a'); // fr 不在 locales 中，视为普通路径段
  });
});

describe('LocaleSwitcher', () => {
  const original = window.location;
  afterEach(() => { Object.defineProperty(window, 'location', { value: original, writable: true }); });

  it('点击 EN 整页跳转到对应 locale 路径', async () => {
    const loc = { pathname: '/zh/projects/1', search: '?tab=a', href: '' };
    Object.defineProperty(window, 'location', { value: loc, writable: true });
    renderUI(<LocaleSwitcher />);
    await act(async () => { screen.getByText('EN').click(); });
    expect(loc.href).toBe('/en/projects/1?tab=a');
  });

  it('切换语言保留 #hash', async () => {
    const loc = { pathname: '/zh/docs', search: '?q=1', hash: '#section-2', href: '' };
    Object.defineProperty(window, 'location', { value: loc, writable: true });
    renderUI(<LocaleSwitcher />);
    await act(async () => { screen.getByText('EN').click(); });
    expect(loc.href).toBe('/en/docs?q=1#section-2');
  });
});

describe('HelpTip', () => {
  it('图标带可访问名称', async () => {
    renderUI(<HelpTip content="说明" />);
    expect(await screen.findByRole('button', { name: '帮助' })).toBeTruthy();
  });
  it('图标用 lucide CircleHelp，颜色为 secondary（交互提示需 ≥ 3:1）', async () => {
    renderUI(<HelpTip content="说明" />);
    const btn = await screen.findByRole('button', { name: '帮助' });
    expect(btn.querySelector('svg.lucide-circle-help')).not.toBeNull();
    expect(btn.querySelector('.anticon')).toBeNull();
    expect(btn.style.color).toBe('var(--glint-text-secondary)');
  });
  it.each(['{Enter}', ' '])('键盘聚焦后按 %s 弹出说明', async (key) => {
    renderUI(<HelpTip content="说明内容" />);
    const btn = await screen.findByRole('button', { name: '帮助' });
    act(() => btn.focus());
    await userEvent.keyboard(key);
    expect(await screen.findByText('说明内容')).toBeTruthy();
  });
});

describe('AppVersion', () => {
  it('显示版本与构建时间', () => {
    render(<AppVersion version="1.2.3" buildTime="2026-10-07T08:09:10.000Z" />);
    expect(screen.getByText('v1.2.3')).toBeTruthy();
    expect(screen.getByText('2026-10-07 08:09 UTC')).toBeTruthy();
  });
  it('没有构建时间时只显示版本', () => {
    render(<AppVersion version="1.2.3" />);
    expect(screen.queryByText(/UTC/)).toBeNull();
  });
});
