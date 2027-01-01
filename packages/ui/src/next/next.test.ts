// @vitest-environment node
import { describe, it, expect } from 'vitest';
import { createGlintRouting, resolveLocale, mergeMessages, GLINT_LOCALES, APP_ACCENTS, shellSize, neutral, deriveAccent, glintCssVars } from './index';

describe('next helpers', () => {
  it('默认 zh/en，默认 zh', () => {
    const r = createGlintRouting();
    expect([...r.locales]).toEqual([...GLINT_LOCALES]);
    expect(r.defaultLocale).toBe('zh');
  });
  it('resolveLocale 非法值回退默认', () => {
    const r = createGlintRouting();
    expect(resolveLocale('en', r)).toBe('en');
    expect(resolveLocale('fr', r)).toBe('zh');
    expect(resolveLocale(undefined, r)).toBe('zh');
  });
  it('mergeMessages 注入 glint 命名空间且不覆盖 App 自己的 key', () => {
    const m = mergeMessages({ nav: { home: '首页' } }, 'en');
    expect(m.nav).toEqual({ home: '首页' });
    expect((m.glint as { shell: { logout: string } }).shell.logout).toBe('Sign out');
  });
  it('mergeMessages：带地区的 locale 按语言前缀取文案，未知语言回退 en', () => {
    const logout = (locale: string) => (mergeMessages({}, locale).glint as { shell: { logout: string } }).shell.logout;
    expect(logout('zh')).toBe('退出登录');
    expect(logout('zh-TW')).toBe('退出登录');
    expect(logout('en-US')).toBe('Sign out');
    expect(logout('pt')).toBe('Sign out');
    // Beta 语言（fr 等）有自己的 glint 文案
    expect(logout('fr')).not.toBe('Sign out');
  });
  it('v1 遗留导出（ProLayout 时代）已移除', async () => {
    const mod: Record<string, unknown> = await import('./index');
    for (const k of ['GLINT_BRAND', 'glintToken', 'glintComponents', 'proLayoutToken']) expect(mod[k], k).toBeUndefined();
  });
  it('外壳尺寸 token 可从服务端入口取值', () => {
    expect(shellSize).toEqual({ siderWidth: 232, siderCollapsedWidth: 56, topbarHeight: 52, narrowBreakpoint: 768 });
  });
  it('v2 纯 token 与派生函数可从服务端入口取值', () => {
    expect(APP_ACCENTS.gate).toBe('#4f46e5');
    expect(neutral.dark.bg).toBe('#0b1120');
    expect(deriveAccent(APP_ACCENTS.gate, 'light').primary).toBe(APP_ACCENTS.gate);
    expect(glintCssVars({ accent: APP_ACCENTS.gate, mode: 'light' })['--glint-primary']).toBe(APP_ACCENTS.gate);
  });
});
