// 把设计 token 输出为 CSS 变量（--glint-*），供 antd 之外的自定义样式使用
import { deriveAccent } from './contrast';
import { fontFamily, fontSize, motion, neutral, radius, semantic } from './tokens';

export function glintCssVars(opts: { accent: string; mode: 'light' | 'dark' }): Record<`--glint-${string}`, string> {
  const n = neutral[opts.mode];
  const d = deriveAccent(opts.accent, opts.mode);
  return {
    '--glint-primary': d.primary,
    '--glint-on-primary': d.onPrimary,
    '--glint-selected-bg': d.selectedBg,
    '--glint-selected-text': d.selectedText,
    // 链接 / 作文字用的强调色（对 bg、bg-subtle 与 hover ≥ 4.5）；--glint-primary 只用于填充、描边、图标
    '--glint-link': d.link,
    '--glint-bg': n.bg,
    '--glint-bg-subtle': n.bgSubtle,
    '--glint-border': n.border,
    '--glint-border-strong': n.borderStrong,
    '--glint-text': n.text,
    '--glint-text-secondary': n.textSecondary,
    '--glint-text-tertiary': n.textTertiary,
    '--glint-hover': n.hover,
    '--glint-success': semantic.success,
    '--glint-warning': semantic.warning,
    '--glint-error': semantic.error,
    '--glint-info': semantic.info,
    '--glint-radius-control': `${radius.control}px`,
    '--glint-radius-card': `${radius.card}px`,
    '--glint-radius-logo': `${radius.logo}px`,
    '--glint-font-family': fontFamily,
    '--glint-font-size': `${fontSize.body}px`,
    '--glint-motion-duration': `${motion.duration}ms`,
    '--glint-motion-easing': motion.easing,
  };
}

/** 变量表 → `:root{...}` 样式文本（值均来自 token / 已校验的十六进制强调色） */
export function glintCssText(vars: Record<string, string>): string {
  return `:root{${Object.entries(vars).map(([k, v]) => `${k}:${v}`).join(';')}}`;
}
