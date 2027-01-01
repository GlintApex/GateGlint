// 对比度计算与强调色派生（WCAG 2.x 相对亮度），纯函数，服务端安全
import { neutral, onColor, pole } from './tokens';

type RGB = [number, number, number];

function parse(hex: string): RGB {
  const m = /^#([0-9a-f]{3}|[0-9a-f]{6})$/i.exec(hex);
  if (!m) throw new Error(`invalid hex color: ${hex}`);
  const h = m[1].length === 3 ? [...m[1]].map((c) => c + c).join('') : m[1];
  const n = parseInt(h, 16);
  return [(n >> 16) & 255, (n >> 8) & 255, n & 255];
}

function toHex([r, g, b]: RGB): string {
  return '#' + [r, g, b].map((v) => Math.round(Math.min(255, Math.max(0, v))).toString(16).padStart(2, '0')).join('');
}

function luminance(hex: string): number {
  const [r, g, b] = parse(hex).map((v) => {
    const s = v / 255;
    return s <= 0.03928 ? s / 12.92 : ((s + 0.055) / 1.055) ** 2.4;
  });
  return 0.2126 * r + 0.7152 * g + 0.0722 * b;
}

/** WCAG 对比度（1–21），与前景/背景顺序无关 */
export function contrastRatio(fg: string, bg: string): number {
  const [a, b] = [luminance(fg), luminance(bg)].sort((x, y) => y - x);
  return (a + 0.05) / (b + 0.05);
}

/** 向 `to` 混合 t（0–1） */
function mix(from: string, to: string, t: number): string {
  const a = parse(from), b = parse(to);
  return toHex(a.map((v, i) => v + (b[i] - v) * t) as RGB);
}

/** 不断向 `toward`（纯黑/纯白）推进，直到 ok(color) 成立；40 步仍不成立则直接取 toward（此时对比度最大） */
function shiftUntil(color: string, toward: string, ok: (c: string) => boolean): string {
  let c = color;
  for (let i = 0; i < 40; i++) {
    if (ok(c)) return c;
    c = mix(c, toward, 0.06);
  }
  return ok(c) ? c : toward;
}

/** 在两种反色（白 / 深墨）里取对比度更高者 */
export function bestOn(bg: string): string {
  return contrastRatio(onColor.light, bg) >= contrastRatio(onColor.dark, bg) ? onColor.light : onColor.dark;
}

export interface DerivedAccent {
  primary: string; selectedBg: string; selectedText: string; onPrimary: string;
  /** 链接色（及悬停 / 按下）：在页面底、浅底与悬停底上均 ≥ 4.5 */
  link: string; linkHover: string; linkActive: string;
}

/**
 * 由强调色派生主题所需的 4 个颜色，并保证：
 * - 主按钮：onPrimary / primary ≥ 4.5；primary 对页面底 ≥ 3（图标、描边可辨）
 * - 选中态：selectedText / selectedBg ≥ 4.5
 * - 链接：link 在 bg、bgSubtle 与 hover（表格悬停行 / 排序列）上 ≥ 4.5；悬停 / 按下继续向黑（亮）/ 白（暗）推进，对比度只升不降
 * 亮色优先保持品牌色（已达标时原样返回）；不达标则向黑加深。暗色向白提亮。
 */
export function deriveAccent(accent: string, mode: 'light' | 'dark'): DerivedAccent {
  const base = neutral[mode].bg;
  const toward = mode === 'light' ? pole.black : pole.white;
  const primary = shiftUntil(accent.toLowerCase(), toward, (c) =>
    contrastRatio(c, base) >= 3 && contrastRatio(bestOn(c), c) >= 4.5);
  const selectedBg = mix(primary, base, mode === 'light' ? 0.9 : 0.8);
  const selectedText = shiftUntil(primary, toward, (c) => contrastRatio(c, selectedBg) >= 4.5);
  // 链接也出现在表格悬停行（rowHoverBg = hover）与排序列（antd 的 colorFillAlter 叠在页面底上，介于 bg 与 hover 之间）上：
  // hover 是链接会落到的离页面底最远的中性底（亮色最深、暗色最亮），对它达标即对排序列达标（theme.test 按 antd 实际值守护）
  const surfaces = [base, neutral[mode].bgSubtle, neutral[mode].hover];
  const link = shiftUntil(primary, toward, (c) => surfaces.every((s) => contrastRatio(c, s) >= 4.5));
  return {
    primary, selectedBg, selectedText, onPrimary: bestOn(primary),
    link, linkHover: mix(link, toward, 0.15), linkActive: mix(link, toward, 0.3),
  };
}

/**
 * 浅底 + 文字（状态标签等）：底色 = 颜色向页面底混合（亮 90% / 暗 80%），
 * 文字从原色出发，在底色上不足 4.5 时向黑（亮）/ 白（暗）推进。
 */
export function deriveTint(color: string, mode: 'light' | 'dark'): { bg: string; text: string } {
  const base = neutral[mode].bg;
  const c = color.toLowerCase();
  const bg = mix(c, base, mode === 'light' ? 0.9 : 0.8);
  const text = shiftUntil(c, mode === 'light' ? pole.black : pole.white, (x) => contrastRatio(x, bg) >= 4.5);
  return { bg, text };
}

/**
 * 作文字用的颜色：从 color 出发，向黑（亮）/ 白（暗）推进，直到在所有给定底色上都 ≥ 4.5；已达标则原样返回。
 * 用于语义色在暗色下作文字（如危险按钮文字、危险区标题）。
 */
export function readableOn(color: string, mode: 'light' | 'dark', bgs: readonly string[]): string {
  return shiftUntil(color.toLowerCase(), mode === 'light' ? pole.black : pole.white, (c) => bgs.every((b) => contrastRatio(c, b) >= 4.5));
}
