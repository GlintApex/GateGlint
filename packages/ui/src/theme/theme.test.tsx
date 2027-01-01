import { describe, it, expect, vi } from 'vitest';
import { act, render, screen } from '@testing-library/react';
import { renderToString } from 'react-dom/server';
import { theme as antdTheme } from 'antd';
import { APP_ACCENTS, density, fontFamily, fontSize, neutral, radius, semantic } from './tokens';
import { contrastRatio, deriveAccent, deriveTint } from './contrast';
import { createGlintTheme } from './createGlintTheme';
import { glintCssVars } from './cssVars';
import * as cssVarsModule from './cssVars';
import * as mainEntry from '../index';
import * as nextEntry from '../next/index';
import { ThemeModeProvider, useAppearance, useThemeSetting } from './ThemeModeProvider';

function Probe() {
  const { mode, setMode } = useThemeSetting();
  const appearance = useAppearance();
  return (
    <div>
      <span data-testid="mode">{mode}</span>
      <span data-testid="appearance">{appearance}</span>
      <button onClick={() => setMode('dark')}>dark</button>
    </div>
  );
}

/** 取 ThemeModeProvider 渲染的 :root 变量样式文本 */
const varsCss = (): string => document.querySelector('style[data-glint-vars]')?.textContent ?? '';

describe('createGlintTheme', () => {
  it('说明文字（Typography secondary / Result 副标题 / 面包屑链接）在页面底与浅底上 ≥ 4.5', () => {
    for (const mode of ['light', 'dark'] as const) {
      const desc = createGlintTheme({ accent: APP_ACCENTS.demo, mode }).token!.colorTextDescription as string;
      expect(desc).toBe(neutral[mode].textSecondary);
      expect(contrastRatio(desc, neutral[mode].bg)).toBeGreaterThanOrEqual(4.5);
      expect(contrastRatio(desc, neutral[mode].bgSubtle)).toBeGreaterThanOrEqual(4.5);
    }
  });
  it('语义色文字（colorSuccessText 等：StatCard 趋势、Alert、Typography type）在页面底与浅底上 ≥ 4.5', () => {
    for (const mode of ['light', 'dark'] as const) {
      const tk = createGlintTheme({ accent: APP_ACCENTS.demo, mode }).token! as Record<string, string>;
      for (const k of ['Success', 'Info', 'Warning', 'Error']) {
        expect(contrastRatio(tk[`color${k}Text`]!, neutral[mode].bg), `${mode} ${k}`).toBeGreaterThanOrEqual(4.5);
        expect(contrastRatio(tk[`color${k}Text`]!, neutral[mode].bgSubtle), `${mode} ${k}`).toBeGreaterThanOrEqual(4.5);
      }
    }
  });
  it('状态标签（success / processing / warning / error）文字在其浅底上 ≥ 4.5', () => {
    for (const mode of ['light', 'dark'] as const) {
      const tag = createGlintTheme({ accent: APP_ACCENTS.demo, mode }).components!.Tag! as Record<string, string>;
      for (const k of ['Success', 'Info', 'Warning', 'Error']) {
        expect(contrastRatio(tag[`color${k}`]!, tag[`color${k}Bg`]!), `${mode} ${k}`).toBeGreaterThanOrEqual(4.5);
      }
    }
  });
  it('侧栏菜单分组标题在侧栏底色上满足 WCAG AA（≥ 4.5，axe color-contrast）', () => {
    for (const mode of ['light', 'dark'] as const) {
      const c = createGlintTheme({ accent: APP_ACCENTS.demo, mode }).components!;
      const title = c.Menu!.groupTitleColor as string;
      expect(title).toBeDefined();
      expect(contrastRatio(title, c.Layout!.siderBg as string)).toBeGreaterThanOrEqual(4.5);
    }
  });
  it('链接色取自强调色派生（不是 antd 由 colorInfo 派生的信息蓝）', () => {
    for (const mode of ['light', 'dark'] as const) {
      const d = deriveAccent(APP_ACCENTS.loca, mode);
      const tk = createGlintTheme({ accent: APP_ACCENTS.loca, mode }).token!;
      expect(tk.colorLink).toBe(d.link);
      expect(tk.colorLinkHover).toBe(d.linkHover);
      expect(tk.colorLinkActive).toBe(d.linkActive);
    }
  });
  it('token 与设计 token 一致', () => {
    const t = createGlintTheme({ accent: APP_ACCENTS.gate, mode: 'light' });
    expect(t.token?.colorPrimary).toBe(deriveAccent(APP_ACCENTS.gate, 'light').primary);
    expect(t.token?.borderRadius).toBe(radius.control);
    expect(t.token?.fontSize).toBe(fontSize.body);
    expect(t.token?.fontFamily).toBe(fontFamily);
    expect(t.algorithm).toContain(antdTheme.defaultAlgorithm);
  });
  it('暗色使用 darkAlgorithm，背景取暗色中性色', () => {
    const t = createGlintTheme({ accent: APP_ACCENTS.gate, mode: 'dark' });
    expect(t.algorithm).toContain(antdTheme.darkAlgorithm);
    expect(t.token?.colorBgBase).toBe(neutral.dark.bg);
    expect(t.token?.colorPrimary).toBe(deriveAccent(APP_ACCENTS.gate, 'dark').primary);
  });
  it('表格行高 = 行高 + 上下内边距 + 底边框 = 40', () => {
    const t = createGlintTheme({ accent: APP_ACCENTS.gate, mode: 'light' });
    const dt = antdTheme.getDesignToken();
    const lineHeight = Math.round(dt.fontSize * dt.lineHeight);
    const pad = t.components?.Table?.cellPaddingBlock as number;
    expect(lineHeight + pad * 2 + 1).toBe(density.tableRow);
    expect(density.tableRow).toBe(40);
  });
  it('P13：表头文字在表头底、排序列底、悬停底上对比度均 ≥ 4.5（亮 / 暗）', () => {
    for (const mode of ['light', 'dark'] as const) {
      const tb = createGlintTheme({ accent: APP_ACCENTS.gate, mode }).components?.Table as Record<string, string>;
      for (const bg of [tb.headerBg, tb.headerSortActiveBg, tb.headerSortHoverBg]) {
        expect(bg, mode).toBeTruthy();
        expect(contrastRatio(tb.headerColor!, bg!), `${mode} ${bg}`).toBeGreaterThanOrEqual(4.5);
      }
    }
  });
  it('表单项间距 16', () => {
    const t = createGlintTheme({ accent: APP_ACCENTS.gate, mode: 'light' });
    expect(t.components?.Form?.itemMarginBottom).toBe(16);
  });
  it('菜单选中态使用派生色，卡片圆角取 card', () => {
    const d = deriveAccent(APP_ACCENTS.loca, 'light');
    const t = createGlintTheme({ accent: APP_ACCENTS.loca, mode: 'light' });
    expect(t.components?.Menu?.itemSelectedBg).toBe(d.selectedBg);
    expect(t.components?.Menu?.itemSelectedColor).toBe(d.selectedText);
    expect(t.components?.Card?.borderRadiusLG).toBe(radius.card);
  });
});

describe('antd 实际生效的 token（经算法计算后，C1 / I5 暗色回归）', () => {
  // antd 的算法会按种子重新生成色板（暗色下 colorPrimary 等会被改写），所以必须检查 getDesignToken 的结果，而不只是配置值
  const MODES = ['light', 'dark'] as const;
  for (const mode of MODES) {
    for (const app of Object.keys(APP_ACCENTS) as (keyof typeof APP_ACCENTS)[]) {
      it(`${app} · ${mode}：主色 / 底色按设计 token 生效，作文字用的颜色在各层底色上 ≥ 4.5`, () => {
        const cfg = createGlintTheme({ accent: APP_ACCENTS[app], mode });
        const tk = antdTheme.getDesignToken(cfg) as unknown as Record<string, string>;
        const d = deriveAccent(APP_ACCENTS[app], mode);
        expect(tk.colorPrimary).toBe(d.primary);
        expect(tk.colorLink).toBe(d.link);
        expect(tk.colorBgContainer).toBe(neutral[mode].bg);
        const bgs = [tk.colorBgContainer!, tk.colorBgElevated!, tk.colorBgLayout!];
        const tabs = cfg.components!.Tabs as Record<string, string>;
        for (const fg of [tk.colorLink!, tk.colorPrimaryText!, tk.colorError!, tk.colorErrorText!, tabs.itemSelectedColor!]) {
          for (const bg of bgs) expect(contrastRatio(fg, bg), `${fg} on ${bg}`).toBeGreaterThanOrEqual(4.5);
        }
        // 实心危险按钮：文字对 colorError 底 ≥ 4.5
        const btn = cfg.components!.Button as Record<string, string>;
        expect(contrastRatio(btn.dangerColor!, tk.colorError!)).toBeGreaterThanOrEqual(4.5);
        // 数字徽标：文字对 colorError 底 ≥ 4.5
        const badge = cfg.components!.Badge as Record<string, string>;
        expect(contrastRatio(badge.colorTextLightSolid!, tk.colorError!)).toBeGreaterThanOrEqual(4.5);
      });
      // U4：表格里的链接会落在比页面底更"靠近链接色"的底上——排序列（antd 默认 bodySortBg = colorFillAlter 叠在容器底上）
      // 与悬停行（rowHoverBg）。只对页面底派生的链接色在这两处会掉到 4.5 以下（暗色 game 排序列 4.42、悬停行 4.14），axe 会报。
      it(`${app} · ${mode}：表格排序列底与悬停行底上，链接色（含悬停 / 按下）≥ 4.5`, () => {
        const cfg = createGlintTheme({ accent: APP_ACCENTS[app], mode });
        const tk = antdTheme.getDesignToken(cfg) as unknown as Record<string, string>;
        const tb = cfg.components!.Table as Record<string, string>;
        const sortBg = tb.bodySortBg ?? onBackground(tk.colorFillAlter!, tk.colorBgContainer!);
        for (const bg of [sortBg, tb.rowHoverBg!]) {
          for (const fg of [tk.colorLink!, tk.colorLinkHover!, tk.colorLinkActive!]) {
            expect(contrastRatio(fg, bg), `${fg} on ${bg}`).toBeGreaterThanOrEqual(4.5);
          }
        }
      });
    }
  }
});

/** 半透明色叠在不透明底上的实际颜色（与 antd Table 计算 bodySortBg 的方式一致：FastColor#onBackground） */
function onBackground(fill: string, bg: string): string {
  const rgba = (c: string): number[] => {
    const m = /^rgba?\(([^)]+)\)$/.exec(c);
    if (m) { const [r, g, b, a = 1] = m[1]!.split(',').map(Number); return [r!, g!, b!, a]; }
    const h = c.slice(1);
    return [0, 2, 4].map((i) => parseInt(h.slice(i, i + 2), 16)).concat(h.length === 8 ? parseInt(h.slice(6), 16) / 255 : 1);
  };
  const [fr, fg, fb, fa] = rgba(fill), [br, bg_, bb] = rgba(bg);
  return '#' + [[fr, br], [fg, bg_], [fb, bb]].map(([f, b]) => Math.round(f! * fa! + b! * (1 - fa!)).toString(16).padStart(2, '0')).join('');
}

describe('deriveTint', () => {
  it('浅底 + 文字：文字在浅底上 ≥ 4.5；浅底与页面底接近（亮色更浅、暗色更深）', () => {
    for (const mode of ['light', 'dark'] as const) {
      for (const c of Object.values(semantic)) {
        const { bg, text } = deriveTint(c, mode);
        expect(contrastRatio(text, bg), `${mode} ${c}`).toBeGreaterThanOrEqual(4.5);
        expect(contrastRatio(bg, neutral[mode].bg)).toBeLessThan(1.6);
      }
    }
  });
});

describe('glintCssVars', () => {
  it('输出 --glint-* 变量，主色来自派生结果', () => {
    const v = glintCssVars({ accent: APP_ACCENTS.gate, mode: 'dark' });
    expect(v['--glint-primary']).toBe(deriveAccent(APP_ACCENTS.gate, 'dark').primary);
    expect(v['--glint-bg']).toBe(neutral.dark.bg);
    expect(v['--glint-radius-card']).toBe('10px');
    expect(Object.keys(v).every((k) => k.startsWith('--glint-'))).toBe(true);
  });
});

describe('首帧变量只由 ThemeModeProvider 输出（C1 回归）', () => {
  it('不再导出 glintHtmlStyle（<html> 内联变量会压过暗色 :root 变量）', () => {
    expect('glintHtmlStyle' in cssVarsModule).toBe(false);
    expect('glintHtmlStyle' in mainEntry).toBe(false);
    expect('glintHtmlStyle' in nextEntry).toBe(false);
  });
  it('切到暗色后，根元素计算出的 --glint-bg 为暗色值', () => {
    render(<ThemeModeProvider storageKey="t.c1"><Probe /></ThemeModeProvider>);
    const bg = () => getComputedStyle(document.documentElement).getPropertyValue('--glint-bg').trim();
    expect(bg()).toBe(neutral.light.bg);
    act(() => screen.getByText('dark').click());
    expect(bg()).toBe(neutral.dark.bg);
  });
});

describe('ThemeModeProvider', () => {
  it('服务端渲染的首帧就带 --glint-primary（避免变量缺失闪烁）', () => {
    const html = renderToString(<ThemeModeProvider><Probe /></ThemeModeProvider>);
    expect(html).toContain('--glint-primary');
    expect(html).toContain(deriveAccent(APP_ACCENTS.gate, 'light').primary);
  });
  it('默认 auto/light；切换后写入 data-theme、CSS 变量与 localStorage', () => {
    render(<ThemeModeProvider storageKey="t.mode"><Probe /></ThemeModeProvider>);
    expect(screen.getByTestId('mode').textContent).toBe('auto');
    expect(screen.getByTestId('appearance').textContent).toBe('light');
    expect(varsCss()).toContain(`--glint-primary:${deriveAccent(APP_ACCENTS.gate, 'light').primary}`);
    act(() => screen.getByText('dark').click());
    expect(screen.getByTestId('appearance').textContent).toBe('dark');
    expect(document.documentElement.dataset.theme).toBe('dark');
    expect(varsCss()).toContain(`--glint-primary:${deriveAccent(APP_ACCENTS.gate, 'dark').primary}`);
    expect(window.localStorage.getItem('t.mode')).toBe('dark');
  });
  it('accent 变化时旧变量被替换，不残留', () => {
    const r = render(<ThemeModeProvider storageKey="t.swap" accent={APP_ACCENTS.loca}><Probe /></ThemeModeProvider>);
    r.rerender(<ThemeModeProvider storageKey="t.swap" accent={APP_ACCENTS.desk}><Probe /></ThemeModeProvider>);
    expect(varsCss()).toContain(deriveAccent(APP_ACCENTS.desk, 'light').primary);
    expect(varsCss()).not.toContain(deriveAccent(APP_ACCENTS.loca, 'light').primary);
    expect(document.querySelectorAll('style[data-glint-vars]').length).toBe(1);
  });
  it('accent 属性改变强调色', () => {
    render(<ThemeModeProvider storageKey="t.accent" accent={APP_ACCENTS.loca}><Probe /></ThemeModeProvider>);
    expect(varsCss()).toContain(`--glint-primary:${deriveAccent(APP_ACCENTS.loca, 'light').primary}`);
  });
  it('从 localStorage 恢复', () => {
    window.localStorage.setItem('t.mode', 'dark');
    render(<ThemeModeProvider storageKey="t.mode"><Probe /></ThemeModeProvider>);
    expect(screen.getByTestId('mode').textContent).toBe('dark');
  });
  it('localStorage 抛错时仍可切换（只是不持久化）', () => {
    const get = vi.spyOn(Storage.prototype, 'getItem').mockImplementation(() => { throw new Error('denied'); });
    const set = vi.spyOn(Storage.prototype, 'setItem').mockImplementation(() => { throw new Error('denied'); });
    try {
      render(<ThemeModeProvider><Probe /></ThemeModeProvider>);
      act(() => screen.getByText('dark').click());
      expect(screen.getByTestId('appearance').textContent).toBe('dark');
    } finally {
      get.mockRestore();
      set.mockRestore();
    }
  });
  it('auto 模式跟随系统暗色，并响应 change 事件', () => {
    const original = window.matchMedia;
    let onChange: ((e: { matches: boolean }) => void) | undefined;
    const removeEventListener = vi.fn();
    window.matchMedia = ((query: string) => ({
      matches: true, media: query,
      addEventListener: (_: string, l: (e: { matches: boolean }) => void) => { onChange = l; },
      removeEventListener,
    })) as unknown as typeof window.matchMedia;
    try {
      const r = render(<ThemeModeProvider storageKey="t.auto"><Probe /></ThemeModeProvider>);
      expect(screen.getByTestId('mode').textContent).toBe('auto');
      expect(screen.getByTestId('appearance').textContent).toBe('dark');
      expect(document.documentElement.dataset.theme).toBe('dark');
      act(() => onChange?.({ matches: false }));
      expect(screen.getByTestId('appearance').textContent).toBe('light');
      expect(document.documentElement.dataset.theme).toBe('light');
      act(() => onChange?.({ matches: true }));
      expect(screen.getByTestId('appearance').textContent).toBe('dark');
      r.unmount();
      expect(removeEventListener).toHaveBeenCalledWith('change', onChange);
    } finally {
      window.matchMedia = original;
    }
  });
});
