import { describe, it, expect } from 'vitest';
import { contrastRatio, deriveAccent } from './contrast';
import { APP_ACCENTS, logPalette, neutral, semantic } from './tokens';

const MODES = ['light', 'dark'] as const;
const APPS = Object.keys(APP_ACCENTS) as (keyof typeof APP_ACCENTS)[];

/** 十六进制颜色 → 色相角（0–360） */
function hue(hex: string): number {
  const n = parseInt(hex.slice(1), 16);
  const [r, g, b] = [(n >> 16) & 255, (n >> 8) & 255, n & 255].map((v) => v / 255);
  const max = Math.max(r, g, b), min = Math.min(r, g, b), d = max - min;
  if (d === 0) return 0;
  const h = max === r ? ((g - b) / d) % 6 : max === g ? (b - r) / d + 2 : (r - g) / d + 4;
  return (h * 60 + 360) % 360;
}

/** 十六进制颜色 → CIELAB（D65） */
function lab(hex: string): [number, number, number] {
  const n = parseInt(hex.slice(1), 16);
  const [r, g, b] = [(n >> 16) & 255, (n >> 8) & 255, n & 255]
    .map((v) => v / 255).map((v) => (v <= 0.04045 ? v / 12.92 : ((v + 0.055) / 1.055) ** 2.4)) as [number, number, number];
  const x = (r * 0.4124 + g * 0.3576 + b * 0.1805) / 0.95047;
  const y = r * 0.2126 + g * 0.7152 + b * 0.0722;
  const z = (r * 0.0193 + g * 0.1192 + b * 0.9505) / 1.08883;
  const f = (t: number): number => (t > 216 / 24389 ? Math.cbrt(t) : ((24389 / 27) * t + 16) / 116);
  return [116 * f(y) - 16, 500 * (f(x) - f(y)), 200 * (f(y) - f(z))];
}

/** CIEDE2000 色差（Sharma 2005）：约 2 以下肉眼难分，10 以上一眼可分 */
function deltaE2000(c1: string, c2: string): number {
  return deltaE2000Lab(lab(c1), lab(c2));
}
/** 平均色相 h̄'（Sharma 2005 式 14）：消色时取和；跨 0° 时按和是否 ≥ 360 减 / 加 360 后取半，结果落在 [0, 360) */
function meanHue(h1: number, h2: number, C1: number, C2: number): number {
  if (C1 * C2 === 0) return h1 + h2;
  if (Math.abs(h1 - h2) <= 180) return (h1 + h2) / 2;
  return h1 + h2 < 360 ? (h1 + h2 + 360) / 2 : (h1 + h2 - 360) / 2;
}
function deltaE2000Lab([L1, a1, b1]: [number, number, number], [L2, a2, b2]: [number, number, number]): number {
  const rad = Math.PI / 180;
  const Cb = (Math.hypot(a1, b1) + Math.hypot(a2, b2)) / 2;
  const G = 0.5 * (1 - Math.sqrt(Cb ** 7 / (Cb ** 7 + 25 ** 7)));
  const ap1 = a1 * (1 + G), ap2 = a2 * (1 + G);
  const Cp1 = Math.hypot(ap1, b1), Cp2 = Math.hypot(ap2, b2);
  const hp = (x: number, y: number): number => (Math.atan2(y, x) / rad + 360) % 360;
  const hp1 = hp(ap1, b1), hp2 = hp(ap2, b2);
  // 消色（任一 C' 为 0）时色相无意义：Δh' 取 0（Sharma 式 10）
  let dh = Cp1 * Cp2 === 0 ? 0 : hp2 - hp1;
  if (dh > 180) dh -= 360;
  if (dh < -180) dh += 360;
  const dL = L2 - L1, dC = Cp2 - Cp1, dH = 2 * Math.sqrt(Cp1 * Cp2) * Math.sin((dh / 2) * rad);
  const Lb = (L1 + L2) / 2, Cpb = (Cp1 + Cp2) / 2;
  const hb = meanHue(hp1, hp2, Cp1, Cp2);
  const T = 1 - 0.17 * Math.cos((hb - 30) * rad) + 0.24 * Math.cos(2 * hb * rad) + 0.32 * Math.cos((3 * hb + 6) * rad) - 0.2 * Math.cos((4 * hb - 63) * rad);
  const SL = 1 + (0.015 * (Lb - 50) ** 2) / Math.sqrt(20 + (Lb - 50) ** 2), SC = 1 + 0.045 * Cpb, SH = 1 + 0.015 * Cpb * T;
  const RT = -2 * Math.sqrt(Cpb ** 7 / (Cpb ** 7 + 25 ** 7)) * Math.sin(60 * Math.exp(-(((hb - 275) / 25) ** 2)) * rad);
  return Math.sqrt((dL / SL) ** 2 + (dC / SC) ** 2 + (dH / SH) ** 2 + RT * (dC / SC) * (dH / SH));
}

describe('contrastRatio', () => {
  it('黑白为 21，同色为 1，支持 3 位简写，且与顺序无关', () => {
    expect(contrastRatio('#000000', '#ffffff')).toBeCloseTo(21, 5);
    expect(contrastRatio('#336699', '#336699')).toBeCloseTo(1, 5);
    expect(contrastRatio('#fff', '#000')).toBeCloseTo(21, 5);
    expect(contrastRatio('#ffffff', '#000000')).toBeCloseTo(21, 5);
  });
  it('非法颜色抛错', () => {
    expect(() => contrastRatio('red', '#fff')).toThrow();
  });
});

describe('deriveAccent', () => {
  for (const mode of MODES) {
    for (const app of APPS) {
      it(`${app} · ${mode}：链接色（含悬停 / 按下）在 bg 与 bgSubtle 上 ≥ 4.5`, () => {
        const d = deriveAccent(APP_ACCENTS[app], mode);
        for (const c of [d.link, d.linkHover, d.linkActive]) {
          expect(contrastRatio(c, neutral[mode].bg)).toBeGreaterThanOrEqual(4.5);
          expect(contrastRatio(c, neutral[mode].bgSubtle)).toBeGreaterThanOrEqual(4.5);
        }
        expect(d.linkHover).not.toBe(d.link);
      });
    }
  }
  for (const mode of MODES) {
    for (const app of APPS) {
      it(`${app} · ${mode}：选中态与主按钮对比度达标`, () => {
        const d = deriveAccent(APP_ACCENTS[app], mode);
        expect(contrastRatio(d.selectedText, d.selectedBg)).toBeGreaterThanOrEqual(4.5);
        expect(contrastRatio(d.onPrimary, d.primary)).toBeGreaterThanOrEqual(4.5);
        // 强调色作为文字/图标出现在页面底上时也应可读（非文本最低 3:1）
        expect(contrastRatio(d.primary, neutral[mode].bg)).toBeGreaterThanOrEqual(3);
      });
    }
    it(`${mode}：主文字对页面底 ≥ 7`, () => {
      expect(contrastRatio(neutral[mode].text, neutral[mode].bg)).toBeGreaterThanOrEqual(7);
      expect(contrastRatio(neutral[mode].textSecondary, neutral[mode].bg)).toBeGreaterThanOrEqual(4.5);
      expect(contrastRatio(neutral[mode].textSecondary, neutral[mode].bgSubtle)).toBeGreaterThanOrEqual(4.5);
    });
  }
  it('亮色下保持品牌色不变（已达标时）', () => {
    expect(deriveAccent(APP_ACCENTS.gate, 'light').primary).toBe(APP_ACCENTS.gate);
  });
  it('极浅强调色也会被调整到可用', () => {
    const d = deriveAccent('#ffee00', 'light');
    expect(contrastRatio(d.onPrimary, d.primary)).toBeGreaterThanOrEqual(4.5);
    expect(contrastRatio(d.selectedText, d.selectedBg)).toBeGreaterThanOrEqual(4.5);
  });
});

describe('APP_ACCENTS', () => {
  it('DeskGlint 为 #65a30d（青柠绿）', () => expect(APP_ACCENTS.desk).toBe('#65a30d'));
  it('Gate 为 #4f46e5', () => expect(APP_ACCENTS.gate).toBe('#4f46e5'));
  it('两两色相差 ≥ 25°', () => {
    const near: string[] = [];
    for (let i = 0; i < APPS.length; i++) {
      for (let j = i + 1; j < APPS.length; j++) {
        const diff = Math.abs(hue(APP_ACCENTS[APPS[i]]) - hue(APP_ACCENTS[APPS[j]]));
        if (Math.min(diff, 360 - diff) < 25) near.push(`${APPS[i]}/${APPS[j]}`);
      }
    }
    expect(near).toEqual([]);
  });
  // 强调色铺满主按钮 / 链接 / 选中态；与错误色太近时整个 App 看起来像处处在报错，错误提示也因此失去辨识度。
  // 色相差测不出这件事（#e11d48 与错误色色相只差 8°，但同为高饱和红，ΔE2000 仅 4.2），所以按感知色差守护。
  it('与错误色 ΔE2000 ≥ 10（不被误读为警示色）', () => {
    // Sharma 2005 测试数据第 1 对：ΔE2000 = 2.0425（锁住公式本身，免得写错的公式让断言恒真）
    expect(deltaE2000Lab([50, 2.6772, -79.7751], [50, 0, -82.7485])).toBeCloseTo(2.0425, 4);
    // 第 14 对：两色色相相差 180°、平均色相跨 0°；第 7 对：一侧消色（C' = 0）
    expect(deltaE2000Lab([50, -0.001, 2.49], [50, 0.001, -2.49])).toBeCloseTo(4.8045, 4);
    expect(deltaE2000Lab([50, 0, 0], [50, -1, 2])).toBeCloseTo(2.3669, 4);
    // 平均色相的分支本身（上面两对的 ΔE 对它不敏感：T 以 360° 为周期、RT 在 0° 附近为 0）
    expect(meanHue(350, 20, 1, 1)).toBe(5);
    expect(meanHue(10, 300, 1, 1)).toBe(335);
    expect(meanHue(0, 126.87, 0, 1)).toBe(126.87);
    for (const app of APPS) {
      expect(deltaE2000(APP_ACCENTS[app], semantic.error), app).toBeGreaterThanOrEqual(10);
    }
  });
});

describe('logPalette 对比度', () => {
  it.each(['info', 'warn', 'error', 'timestamp'] as const)('%s 对日志背景 >= 4.5:1', (k) => {
    expect(contrastRatio(logPalette[k], logPalette.bg)).toBeGreaterThanOrEqual(4.5);
  });
});
